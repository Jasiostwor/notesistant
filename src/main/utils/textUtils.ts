import { createHash } from 'node:crypto';

/**
 * Folded (lowercase, diacritic-free) Polish stopwords used for keyword
 * extraction and SQLite FTS5 query construction.
 */
export const POLISH_STOPWORDS = new Set([
  'aby',
  'ale',
  'albo',
  'ani',
  'bez',
  'bo',
  'by',
  'byc',
  'byl',
  'byla',
  'bylo',
  'co',
  'cos',
  'czy',
  'dla',
  'do',
  'gdzie',
  'gdy',
  'go',
  'ich',
  'ile',
  'jak',
  'jaka',
  'jakie',
  'jaki',
  'jako',
  'jego',
  'jej',
  'jest',
  'jestem',
  'jeszcze',
  'jesli',
  'juz',
  'kiedy',
  'kto',
  'ktore',
  'ktory',
  'lub',
  'ma',
  'mam',
  'mi',
  'mnie',
  'moich',
  'moim',
  'moja',
  'moje',
  'mozesz',
  'na',
  'nad',
  'nam',
  'nas',
  'nie',
  'nich',
  'nim',
  'no',
  'notatek',
  'notatkach',
  'notatki',
  'notatce',
  'od',
  'ok',
  'on',
  'ona',
  'one',
  'oni',
  'oraz',
  'po',
  'pod',
  'podsumuj',
  'porownaj',
  'powiedz',
  'przed',
  'przez',
  'przy',
  'sa',
  'sie',
  'sobie',
  'tak',
  'taki',
  'takie',
  'tam',
  'te',
  'tego',
  'tej',
  'temat',
  'ten',
  'tez',
  'to',
  'tu',
  'twoje',
  'tylko',
  'tym',
  'we',
  'wiec',
  'wobec',
  'wszystkie',
  'wszystko',
  'za',
  'ze',
  'znajdz',
]);

/**
 * Normalizes Polish text for diacritic-insensitive matching.
 * Explicitly maps `ł`/`Ł` because Unicode NFD does not decompose the stroke.
 */
export function foldPolishText(value: string): string {
  return value
    .replace(/[łŁ]/g, 'l')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function compareNamesPl(a: string, b: string): number {
  return a.localeCompare(b, 'pl', { numeric: true, sensitivity: 'base' });
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function formatLocalDateIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function extractSearchKeywords(text: string, maxKeywords = 6): string[] {
  const tokens = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .split(/\s+/)
    .filter(
      (token) => token.length >= 3 && !POLISH_STOPWORDS.has(foldPolishText(token)),
    );

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!seen.has(token)) {
      seen.add(token);
      unique.push(token);
    }
  }
  return unique.slice(0, maxKeywords);
}

export function extractSnippet(text: string, query: string): string | null {
  const collapsed = text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) {
    return null;
  }

  let matchIndex = collapsed.toLowerCase().indexOf(query.toLowerCase());
  if (matchIndex < 0) {
    matchIndex = foldPolishText(collapsed).indexOf(foldPolishText(query));
  }
  if (matchIndex < 0) {
    return null;
  }

  const radius = 64;
  const start = Math.max(0, matchIndex - radius);
  const end = Math.min(collapsed.length, matchIndex + query.length + radius);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < collapsed.length ? '…' : '';
  return `${prefix}${collapsed.slice(start, end).trim()}${suffix}`;
}
