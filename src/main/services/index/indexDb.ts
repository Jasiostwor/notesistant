import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { app } from 'electron';
import type { VaultNote } from '../../../shared/ipc';
import { splitMarkdownIntoSections } from '../../utils/markdownParser';
import { foldPolishText, sha256 } from '../../utils/textUtils';
import { float32ToUint8 } from './vectorUtils';

const INDEX_DB_FILENAME = 'notesistant-index.sqlite';

let db: DatabaseSync | null = null;

export interface IndexedNoteRow {
  relative_path: string;
  mtime_ms: number;
  size_bytes: number;
}

export interface ChunkForEmbeddingRow {
  id: number;
  title: string;
  heading: string;
  tags_json: string;
  content: string;
}

export async function ensureIndexDatabase(): Promise<DatabaseSync> {
  if (db) {
    return db;
  }

  const userDataDir = app.getPath('userData');
  await mkdir(userDataDir, { recursive: true });
  const dbPath = join(userDataDir, INDEX_DB_FILENAME);

  const instance = new DatabaseSync(dbPath);
  instance.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      relative_path TEXT PRIMARY KEY,
      vault_path TEXT NOT NULL,
      title TEXT NOT NULL,
      folder TEXT NOT NULL,
      modified_at TEXT NOT NULL,
      mtime_ms INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      frontmatter_json TEXT NOT NULL,
      tags_json TEXT NOT NULL,
      wiki_links_json TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      indexed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      relative_path TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      heading TEXT NOT NULL,
      content TEXT NOT NULL,
      folded_text TEXT NOT NULL,
      char_count INTEGER NOT NULL,
      FOREIGN KEY (relative_path) REFERENCES notes(relative_path) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunks_relative_path ON chunks(relative_path);

    CREATE VIRTUAL TABLE IF NOT EXISTS chunks_fts USING fts5(
      relative_path UNINDEXED,
      title,
      heading,
      tags,
      content,
      folded_text,
      tokenize='unicode61 remove_diacritics 2'
    );

    CREATE TABLE IF NOT EXISTS chunk_embeddings (
      chunk_id INTEGER PRIMARY KEY,
      embedding_model TEXT NOT NULL,
      dimensions INTEGER NOT NULL,
      vector BLOB NOT NULL,
      FOREIGN KEY (chunk_id) REFERENCES chunks(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_chunk_embeddings_model
      ON chunk_embeddings(embedding_model);
  `);

  db = instance;
  return instance;
}

export function closeIndexDatabase(): void {
  if (!db) {
    return;
  }
  try {
    db.close();
  } catch {
    // Ignore close errors on exit
  }
  db = null;
}

export function getMetaValue(
  database: DatabaseSync,
  key: string,
): string | null {
  const row = database
    .prepare('SELECT value FROM meta WHERE key = ?')
    .get(key) as { value?: string } | undefined;
  return typeof row?.value === 'string' ? row.value : null;
}

export function setMetaValue(
  database: DatabaseSync,
  key: string,
  value: string,
): void {
  database
    .prepare(
      'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    )
    .run(key, value);
}

export function clearIndexTables(
  database: DatabaseSync,
  vaultPath: string,
): void {
  database.exec('BEGIN');
  try {
    database.exec('DELETE FROM chunks_fts;');
    database.exec('DELETE FROM chunk_embeddings;');
    database.exec('DELETE FROM chunks;');
    database.exec('DELETE FROM notes;');
    setMetaValue(database, 'vault_path', vaultPath);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export function getIndexCounts(
  database: DatabaseSync,
  embeddingModel: string | null,
): { totalNotes: number; totalChunks: number; embeddedChunks: number } {
  const noteCountRow = database
    .prepare('SELECT COUNT(*) AS count FROM notes')
    .get() as { count?: number } | undefined;
  const chunkCountRow = database
    .prepare('SELECT COUNT(*) AS count FROM chunks')
    .get() as { count?: number } | undefined;

  let embeddedChunks = 0;
  if (embeddingModel) {
    const embRow = database
      .prepare(
        'SELECT COUNT(*) AS count FROM chunk_embeddings WHERE embedding_model = ?',
      )
      .get(embeddingModel) as { count?: number } | undefined;
    embeddedChunks = Number(embRow?.count ?? 0);
  }

  return {
    totalNotes: Number(noteCountRow?.count ?? 0),
    totalChunks: Number(chunkCountRow?.count ?? 0),
    embeddedChunks,
  };
}

export function listIndexedNotes(database: DatabaseSync): IndexedNoteRow[] {
  return database
    .prepare('SELECT relative_path, mtime_ms, size_bytes FROM notes')
    .all() as unknown as IndexedNoteRow[];
}

export function deleteNoteFromDb(
  database: DatabaseSync,
  relativePath: string,
): void {
  database.exec('BEGIN');
  try {
    database
      .prepare(
        'DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE relative_path = ?)',
      )
      .run(relativePath);
    database
      .prepare('DELETE FROM notes WHERE relative_path = ?')
      .run(relativePath);
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}

export function upsertNoteInDb(
  database: DatabaseSync,
  vaultPath: string,
  note: VaultNote,
  mtimeMs: number,
): number[] {
  const frontmatterJson = JSON.stringify(note.frontmatter);
  const tagsJson = JSON.stringify(note.tags);
  const wikiLinksJson = JSON.stringify(note.wikiLinks);
  const contentHash = sha256(
    `${note.title}\n${frontmatterJson}\n${tagsJson}\n${note.content}`,
  );
  const indexedAt = new Date().toISOString();
  const sections = splitMarkdownIntoSections(note);
  const tagsSearchString = note.tags.join(' ');
  const frontmatterValuesText = Object.entries(note.frontmatter)
    .map(([k, v]) => `${k} ${typeof v === 'string' ? v : JSON.stringify(v)}`)
    .join(' ');

  const insertedChunkIds: number[] = [];

  database.exec('BEGIN');
  try {
    database
      .prepare(
        'DELETE FROM chunks_fts WHERE rowid IN (SELECT id FROM chunks WHERE relative_path = ?)',
      )
      .run(note.relativePath);
    database
      .prepare('DELETE FROM chunks WHERE relative_path = ?')
      .run(note.relativePath);

    database
      .prepare(
        `INSERT INTO notes (
          relative_path, vault_path, title, folder, modified_at, mtime_ms,
          size_bytes, frontmatter_json, tags_json, wiki_links_json, content_hash, indexed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(relative_path) DO UPDATE SET
          vault_path = excluded.vault_path,
          title = excluded.title,
          folder = excluded.folder,
          modified_at = excluded.modified_at,
          mtime_ms = excluded.mtime_ms,
          size_bytes = excluded.size_bytes,
          frontmatter_json = excluded.frontmatter_json,
          tags_json = excluded.tags_json,
          wiki_links_json = excluded.wiki_links_json,
          content_hash = excluded.content_hash,
          indexed_at = excluded.indexed_at`,
      )
      .run(
        note.relativePath,
        vaultPath,
        note.title,
        note.folder,
        note.modifiedAt,
        mtimeMs,
        note.sizeBytes,
        frontmatterJson,
        tagsJson,
        wikiLinksJson,
        contentHash,
        indexedAt,
      );

    const insertChunkStmt = database.prepare(
      `INSERT INTO chunks (relative_path, chunk_index, heading, content, folded_text, char_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const insertFtsStmt = database.prepare(
      `INSERT INTO chunks_fts (rowid, relative_path, title, heading, tags, content, folded_text)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );

    sections.forEach((section, index) => {
      const combinedFolded = foldPolishText(
        `${note.title} ${note.folder} ${tagsSearchString} ${frontmatterValuesText} ${section.heading} ${section.content}`,
      );
      const info = insertChunkStmt.run(
        note.relativePath,
        index,
        section.heading,
        section.content,
        combinedFolded,
        section.content.length,
      );
      const chunkId = Number(info.lastInsertRowid);
      insertedChunkIds.push(chunkId);

      insertFtsStmt.run(
        chunkId,
        note.relativePath,
        note.title,
        section.heading,
        tagsSearchString,
        section.content,
        combinedFolded,
      );
    });

    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }

  return insertedChunkIds;
}

export function selectChunksMissingEmbeddings(
  database: DatabaseSync,
  embeddingModel: string,
  onlyChunkIds?: number[],
): ChunkForEmbeddingRow[] {
  if (onlyChunkIds && onlyChunkIds.length > 0) {
    const placeholders = onlyChunkIds.map(() => '?').join(',');
    return database
      .prepare(
        `SELECT c.id, n.title, c.heading, n.tags_json, c.content
         FROM chunks c
         JOIN notes n ON n.relative_path = c.relative_path
         WHERE c.id IN (${placeholders})`,
      )
      .all(...onlyChunkIds) as unknown as ChunkForEmbeddingRow[];
  }

  return database
    .prepare(
      `SELECT c.id, n.title, c.heading, n.tags_json, c.content
       FROM chunks c
       JOIN notes n ON n.relative_path = c.relative_path
       LEFT JOIN chunk_embeddings e
         ON e.chunk_id = c.id AND e.embedding_model = ?
       WHERE e.chunk_id IS NULL
       ORDER BY c.id ASC`,
    )
    .all(embeddingModel) as unknown as ChunkForEmbeddingRow[];
}

export function saveChunkEmbeddingsBatch(
  database: DatabaseSync,
  embeddingModel: string,
  entries: Array<{ chunkId: number; vector: Float32Array }>,
): void {
  const upsertStmt = database.prepare(
    `INSERT INTO chunk_embeddings (chunk_id, embedding_model, dimensions, vector)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(chunk_id) DO UPDATE SET
       embedding_model = excluded.embedding_model,
       dimensions = excluded.dimensions,
       vector = excluded.vector`,
  );

  database.exec('BEGIN');
  try {
    for (const entry of entries) {
      upsertStmt.run(
        entry.chunkId,
        embeddingModel,
        entry.vector.length,
        float32ToUint8(entry.vector),
      );
    }
    database.exec('COMMIT');
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}
