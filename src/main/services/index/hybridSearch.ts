import type { DatabaseSync } from 'node:sqlite';
import type {
  FrontmatterValue,
  LlmConfig,
  RagChunkMatch,
} from '../../../shared/ipc';
import { foldPolishText, POLISH_STOPWORDS } from '../../utils/textUtils';
import { requestLocalEmbeddings } from '../llmHttp';
import { blobToFloat32, cosineSimilarity } from './vectorUtils';

const RRF_K = 60;
const MIN_VECTOR_SIMILARITY = 0.25;
const MAX_CHUNKS_PER_NOTE_IN_RESULTS = 2;

function buildFtsMatchQuery(rawQuery: string): string | null {
  const folded = foldPolishText(rawQuery);
  const rawTokens = folded
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2);

  const meaningful = rawTokens.filter(
    (token) => token.length >= 3 && !POLISH_STOPWORDS.has(token),
  );
  const tokens = meaningful.length > 0 ? meaningful : rawTokens;

  const terms: string[] = [];
  const seen = new Set<string>();

  const pushTerm = (term: string) => {
    const safe = term.replace(/[^\p{L}\p{N}]/gu, '');
    if (safe.length >= 2 && !seen.has(safe)) {
      seen.add(safe);
      terms.push(`${safe}*`);
    }
  };

  for (const token of tokens.slice(0, 10)) {
    pushTerm(token);
    if (token.length >= 6) {
      pushTerm(token.slice(0, Math.max(4, token.length - 2)));
    }
  }

  return terms.length > 0 ? terms.join(' OR ') : null;
}

function parseFrontmatterJson(raw: string): Record<string, FrontmatterValue> {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, FrontmatterValue>;
    }
  } catch {
    // Ignore malformed JSON
  }
  return {};
}

function parseTagsJson(raw: string): string[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((item): item is string => typeof item === 'string');
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function runFts5Search(
  database: DatabaseSync,
  query: string,
  candidatePoolSize: number,
): Map<number, number> {
  const ftsRanks = new Map<number, number>();
  const ftsQuery = buildFtsMatchQuery(query);
  if (!ftsQuery) {
    return ftsRanks;
  }

  try {
    const rows = database
      .prepare(
        `SELECT rowid AS chunk_id,
                bm25(chunks_fts, 0.0, 4.0, 3.0, 2.5, 1.5, 1.0) AS rank_score
         FROM chunks_fts
         WHERE chunks_fts MATCH ?
         ORDER BY rank_score ASC
         LIMIT ?`,
      )
      .all(ftsQuery, candidatePoolSize) as Array<{
      chunk_id: number;
      rank_score: number;
    }>;

    rows.forEach((row, idx) => {
      ftsRanks.set(Number(row.chunk_id), idx + 1);
    });
  } catch {
    // Safe guard against unusual FTS5 syntax
  }

  return ftsRanks;
}

async function runVectorSearch(
  database: DatabaseSync,
  llmConfig: LlmConfig,
  query: string,
  candidatePoolSize: number,
): Promise<Map<number, number>> {
  const vectorRanks = new Map<number, number>();
  const embeddingModel = llmConfig.embeddingModel.trim();
  if (!embeddingModel || !llmConfig.baseUrl.trim()) {
    return vectorRanks;
  }

  const embCountRow = database
    .prepare(
      'SELECT COUNT(*) AS count FROM chunk_embeddings WHERE embedding_model = ?',
    )
    .get(embeddingModel) as { count?: number } | undefined;

  if (Number(embCountRow?.count ?? 0) === 0) {
    return vectorRanks;
  }

  try {
    const queryVectors = await requestLocalEmbeddings(llmConfig, [query]);
    const queryVector = queryVectors?.[0];
    if (!queryVector) {
      return vectorRanks;
    }

    const allVectors = database
      .prepare(
        'SELECT chunk_id, vector FROM chunk_embeddings WHERE embedding_model = ?',
      )
      .all(embeddingModel) as Array<{ chunk_id: number; vector: Uint8Array }>;

    const scored: Array<{ chunkId: number; sim: number }> = [];
    for (const row of allVectors) {
      const sim = cosineSimilarity(queryVector, blobToFloat32(row.vector));
      if (sim >= MIN_VECTOR_SIMILARITY) {
        scored.push({ chunkId: Number(row.chunk_id), sim });
      }
    }

    scored.sort((a, b) => b.sim - a.sim);
    scored.slice(0, candidatePoolSize).forEach((entry, idx) => {
      vectorRanks.set(entry.chunkId, idx + 1);
    });
  } catch {
    // Fall back seamlessly to FTS5 if embedding endpoint is offline
  }

  return vectorRanks;
}

/**
 * Combines SQLite FTS5 BM25 ranking and optional local vector similarity via
 * Reciprocal Rank Fusion (RRF), encouraging cross-note diversity.
 */
export async function executeHybridSearch(
  database: DatabaseSync,
  llmConfig: LlmConfig,
  query: string,
  topK: number,
): Promise<RagChunkMatch[]> {
  const candidatePoolSize = Math.max(20, topK * 4);

  const ftsRanks = runFts5Search(database, query, candidatePoolSize);
  const vectorRanks = await runVectorSearch(
    database,
    llmConfig,
    query,
    candidatePoolSize,
  );

  const candidateIds = new Set<number>([
    ...ftsRanks.keys(),
    ...vectorRanks.keys(),
  ]);
  if (candidateIds.size === 0) {
    return [];
  }

  const fused: Array<{
    chunkId: number;
    score: number;
    matchType: 'fts5' | 'vector' | 'hybrid';
  }> = [];

  for (const chunkId of candidateIds) {
    const ftsRank = ftsRanks.get(chunkId);
    const vecRank = vectorRanks.get(chunkId);

    const ftsScore = ftsRank !== undefined ? 1 / (RRF_K + ftsRank) : 0;
    const vecScore = vecRank !== undefined ? 1.15 / (RRF_K + vecRank) : 0;
    const matchType: 'fts5' | 'vector' | 'hybrid' =
      ftsRank !== undefined && vecRank !== undefined
        ? 'hybrid'
        : vecRank !== undefined
          ? 'vector'
          : 'fts5';

    fused.push({ chunkId, score: ftsScore + vecScore, matchType });
  }

  fused.sort((a, b) => b.score - a.score);

  const topCandidateIds = fused
    .slice(0, candidatePoolSize)
    .map((c) => c.chunkId);
  const placeholders = topCandidateIds.map(() => '?').join(',');
  const chunkRows = database
    .prepare(
      `SELECT c.id, c.relative_path, c.heading, c.content,
              n.title, n.frontmatter_json, n.tags_json
       FROM chunks c
       JOIN notes n ON n.relative_path = c.relative_path
       WHERE c.id IN (${placeholders})`,
    )
    .all(...topCandidateIds) as Array<{
    id: number;
    relative_path: string;
    heading: string;
    content: string;
    title: string;
    frontmatter_json: string;
    tags_json: string;
  }>;

  const rowById = new Map(chunkRows.map((row) => [Number(row.id), row]));

  const selected: RagChunkMatch[] = [];
  const deferred: RagChunkMatch[] = [];
  const perNoteCounts = new Map<string, number>();

  for (const item of fused) {
    const row = rowById.get(item.chunkId);
    if (!row) {
      continue;
    }

    const match: RagChunkMatch = {
      chunkId: item.chunkId,
      relativePath: row.relative_path,
      title: row.title,
      heading: row.heading,
      content: row.content,
      frontmatter: parseFrontmatterJson(row.frontmatter_json),
      tags: parseTagsJson(row.tags_json),
      score: item.score,
      matchType: item.matchType,
    };

    const currentForNote = perNoteCounts.get(row.relative_path) ?? 0;
    if (currentForNote < MAX_CHUNKS_PER_NOTE_IN_RESULTS) {
      selected.push(match);
      perNoteCounts.set(row.relative_path, currentForNote + 1);
      if (selected.length >= topK) {
        break;
      }
    } else {
      deferred.push(match);
    }
  }

  while (selected.length < topK && deferred.length > 0) {
    const next = deferred.shift();
    if (next) {
      selected.push(next);
    }
  }

  return selected;
}
