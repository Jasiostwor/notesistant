import { extname } from 'node:path';
import matter from 'gray-matter';
import type {
  FrontmatterValue,
  VaultFileNode,
  VaultNote,
  WikiLink,
} from '../../shared/ipc';
import { compareNamesPl, foldPolishText } from './textUtils';

const MAX_CHUNK_CHARS = 1_800;
const CHUNK_OVERLAP_CHARS = 150;

export interface SectionChunk {
  heading: string;
  content: string;
  foldedText: string;
}

function normalizeFrontmatterValue(value: unknown): FrontmatterValue {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : String(value);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    const iso = value.toISOString();
    return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeFrontmatterValue(item));
  }
  if (typeof value === 'object') {
    const normalized: { [key: string]: FrontmatterValue } = {};
    for (const [key, entry] of Object.entries(
      value as Record<string, unknown>,
    )) {
      normalized[key] = normalizeFrontmatterValue(entry);
    }
    return normalized;
  }
  return String(value);
}

function normalizeFrontmatterRecord(
  data: unknown,
): Record<string, FrontmatterValue> {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return {};
  }
  const result: Record<string, FrontmatterValue> = {};
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    result[key] = normalizeFrontmatterValue(value);
  }
  return result;
}

export function stripCodeFromMarkdown(markdown: string): string {
  return markdown
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, '')
    .replace(/`[^`\n]+`/g, '');
}

export function parseFrontmatterSafe(rawContent: string): {
  content: string;
  frontmatter: Record<string, FrontmatterValue>;
  frontmatterError: string | null;
} {
  try {
    // Pass `{}` to bypass gray-matter's unbounded internal cache (which also caches failed parses).
    const parsed = matter(rawContent, {});
    return {
      content: parsed.content,
      frontmatter: normalizeFrontmatterRecord(parsed.data),
      frontmatterError: null,
    };
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : 'Nie udało się sparsować nagłówka YAML (frontmatter).';
    return {
      content: rawContent,
      frontmatter: {},
      frontmatterError: message,
    };
  }
}

function collectFrontmatterTags(
  frontmatter: Record<string, FrontmatterValue>,
): string[] {
  const tags: string[] = [];
  const rawFields = [frontmatter['tags'], frontmatter['tag']];

  const pushTag = (raw: string) => {
    const cleaned = raw.trim().replace(/^#+/, '');
    if (cleaned.length > 0) {
      tags.push(cleaned);
    }
  };

  for (const field of rawFields) {
    if (typeof field === 'string') {
      for (const token of field.split(/[,\s]+/)) {
        pushTag(token);
      }
    } else if (Array.isArray(field)) {
      for (const item of field) {
        if (typeof item === 'string') {
          pushTag(item);
        }
      }
    }
  }

  return tags;
}

export function extractTags(
  frontmatter: Record<string, FrontmatterValue>,
  markdownBody: string,
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  const addTag = (tag: string) => {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(tag);
    }
  };

  for (const tag of collectFrontmatterTags(frontmatter)) {
    addTag(tag);
  }

  const stripped = stripCodeFromMarkdown(markdownBody);
  const inlineTagRegex = /(?:^|[\s(])#([\p{L}][\p{L}\p{N}_/-]*)/gu;
  for (const match of stripped.matchAll(inlineTagRegex)) {
    if (match[1]) {
      addTag(match[1]);
    }
  }

  return ordered;
}

export function resolveWikiLinkTarget(
  target: string,
  currentRelativePath: string,
  files: VaultFileNode[],
): string | null {
  const trimmed = target.trim();
  if (trimmed.length === 0) {
    return currentRelativePath;
  }

  const normalizedTarget = trimmed
    .replace(/\\/g, '/')
    .replace(/^\.?\//, '')
    .replace(/\.md$/i, '')
    .toLowerCase();

  if (normalizedTarget.length === 0) {
    return null;
  }

  for (const file of files) {
    const fileWithoutExt = file.relativePath.replace(/\.md$/i, '').toLowerCase();
    if (fileWithoutExt === normalizedTarget) {
      return file.relativePath;
    }
  }

  const suffixNeedle = `/${normalizedTarget}`;
  const suffixMatches = files.filter((file) =>
    file.relativePath.replace(/\.md$/i, '').toLowerCase().endsWith(suffixNeedle),
  );
  if (suffixMatches.length > 0) {
    suffixMatches.sort(
      (a, b) =>
        a.relativePath.split('/').length - b.relativePath.split('/').length ||
        compareNamesPl(a.relativePath, b.relativePath),
    );
    return suffixMatches[0].relativePath;
  }

  const titleMatches = files.filter(
    (file) => file.title.toLowerCase() === normalizedTarget,
  );
  if (titleMatches.length > 0) {
    titleMatches.sort(
      (a, b) =>
        a.relativePath.split('/').length - b.relativePath.split('/').length ||
        compareNamesPl(a.relativePath, b.relativePath),
    );
    return titleMatches[0].relativePath;
  }

  return null;
}

export function extractWikiLinks(
  markdownBody: string,
  currentRelativePath: string,
  files: VaultFileNode[],
): WikiLink[] {
  const stripped = stripCodeFromMarkdown(markdownBody);
  const wikiLinkRegex = /(!)?\[\[([^[\]\n]+)\]\]/g;
  const links: WikiLink[] = [];
  const seen = new Set<string>();

  for (const match of stripped.matchAll(wikiLinkRegex)) {
    const isEmbed = Boolean(match[1]);
    const inner = (match[2] ?? '').trim();
    if (inner.length === 0) {
      continue;
    }

    const pipeIndex = inner.indexOf('|');
    const targetAndAnchor =
      pipeIndex >= 0 ? inner.slice(0, pipeIndex).trim() : inner;
    const alias =
      pipeIndex >= 0 ? inner.slice(pipeIndex + 1).trim() || null : null;

    const hashIndex = targetAndAnchor.indexOf('#');
    const target =
      hashIndex >= 0
        ? targetAndAnchor.slice(0, hashIndex).trim()
        : targetAndAnchor;
    const heading =
      hashIndex >= 0
        ? targetAndAnchor.slice(hashIndex + 1).trim() || null
        : null;

    const dedupeKey = `${isEmbed ? '!' : ''}${target.toLowerCase()}#${(heading ?? '').toLowerCase()}|${(alias ?? '').toLowerCase()}`;
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);

    const looksLikeNonMarkdownAsset =
      isEmbed &&
      extname(target).length > 0 &&
      extname(target).toLowerCase() !== '.md';

    const resolvedPath = looksLikeNonMarkdownAsset
      ? null
      : resolveWikiLinkTarget(target, currentRelativePath, files);

    links.push({
      raw: match[0],
      target,
      heading,
      alias,
      isEmbed,
      resolvedPath,
    });
  }

  return links;
}

export function countWords(markdownBody: string): number {
  const plain = markdownBody.trim();
  if (plain.length === 0) {
    return 0;
  }
  return plain.split(/\s+/).filter(Boolean).length;
}

function splitLongSection(heading: string, rawText: string): SectionChunk[] {
  const trimmed = rawText.trim();
  if (trimmed.length === 0) {
    return [];
  }
  if (trimmed.length <= MAX_CHUNK_CHARS) {
    return [
      {
        heading,
        content: trimmed,
        foldedText: foldPolishText(`${heading} ${trimmed}`),
      },
    ];
  }

  const paragraphs = trimmed.split(/\n{2,}/);
  const results: SectionChunk[] = [];
  let buffer = '';

  const flush = () => {
    const text = buffer.trim();
    if (text.length > 0) {
      results.push({
        heading,
        content: text,
        foldedText: foldPolishText(`${heading} ${text}`),
      });
    }
  };

  for (const para of paragraphs) {
    if (para.length > MAX_CHUNK_CHARS) {
      if (buffer.length > 0) {
        flush();
        buffer = '';
      }
      let offset = 0;
      while (offset < para.length) {
        const slice = para.slice(offset, offset + MAX_CHUNK_CHARS).trim();
        if (slice.length > 0) {
          results.push({
            heading,
            content: slice,
            foldedText: foldPolishText(`${heading} ${slice}`),
          });
        }
        offset += Math.max(200, MAX_CHUNK_CHARS - CHUNK_OVERLAP_CHARS);
      }
      continue;
    }

    if (buffer.length > 0 && buffer.length + para.length + 2 > MAX_CHUNK_CHARS) {
      const overlap = buffer.slice(-CHUNK_OVERLAP_CHARS).trim();
      flush();
      buffer = overlap ? `${overlap}\n\n${para}` : para;
    } else {
      buffer = buffer.length > 0 ? `${buffer}\n\n${para}` : para;
    }
  }

  flush();
  return results;
}

/**
 * Splits a Markdown note into semantic chunks by level-2 (`##`) headings,
 * safely ignoring headings inside fenced code blocks (``` or ~~~).
 */
export function splitMarkdownIntoSections(note: VaultNote): SectionChunk[] {
  const lines = note.content.replace(/\r\n/g, '\n').split('\n');
  const rawSections: Array<{ heading: string; lines: string[] }> = [];

  let currentHeading = '';
  let currentLines: string[] = [];
  let activeFence: string | null = null;

  for (const line of lines) {
    const fenceMatch = /^\s*(```|~~~)/.exec(line);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!activeFence) {
        activeFence = marker;
      } else if (activeFence === marker) {
        activeFence = null;
      }
      currentLines.push(line);
      continue;
    }

    if (!activeFence) {
      const h2Match = /^##\s+(.+?)\s*#*\s*$/.exec(line);
      if (h2Match) {
        if (currentLines.join('\n').trim().length > 0) {
          rawSections.push({ heading: currentHeading, lines: currentLines });
        }
        currentHeading = h2Match[1].trim();
        currentLines = [line];
        continue;
      }

      if (!currentHeading && currentLines.length === 0) {
        const h1Match = /^#\s+(.+?)\s*#*\s*$/.exec(line);
        if (h1Match) {
          currentHeading = h1Match[1].trim();
        }
      }
    }

    currentLines.push(line);
  }

  if (currentLines.join('\n').trim().length > 0) {
    rawSections.push({ heading: currentHeading, lines: currentLines });
  }

  const chunks: SectionChunk[] = [];
  for (const section of rawSections) {
    const body = section.lines.join('\n').trim();
    if (body.length > 0) {
      chunks.push(...splitLongSection(section.heading, body));
    }
  }

  if (chunks.length === 0) {
    const metaSummary = [
      note.title,
      note.tags.length > 0 ? note.tags.map((t) => `#${t}`).join(' ') : '',
      Object.entries(note.frontmatter)
        .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
        .join(', '),
    ]
      .filter(Boolean)
      .join(' — ');

    chunks.push({
      heading: '',
      content: metaSummary || note.title,
      foldedText: foldPolishText(metaSummary || note.title),
    });
  }

  return chunks;
}
