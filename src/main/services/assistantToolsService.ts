import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { join, posix } from 'node:path';
import type {
  CreateInboxNoteRequest,
  CreateInboxNoteResponse,
  DailySummarySource,
  SummarizeRecentDaysRequest,
  SummarizeRecentDaysResponse,
  VaultNote,
} from '../../shared/ipc';
import { formatLocalDateIso } from '../utils/textUtils';
import { isPathWithinRoot } from '../utils/vaultPathUtils';
import { readAppConfig } from './configService';
import {
  getDefaultTagsForTemplate,
  normalizeTemplateTags,
  parseInboxTemplate,
  renderInboxTemplateMarkdown,
  sanitizeNoteSlug,
} from './inboxTemplates';
import { syncVaultIndex } from './indexService';
import { requestLocalChatCompletion } from './llmHttp';
import { readVaultNote, scanVault } from './vaultService';

/**
 * Hard security boundary: AI-created notes may ONLY be written inside AI-Inbox/.
 * Existing user notes outside (and inside) AI-Inbox are NEVER overwritten.
 */
export const AI_INBOX_FOLDER = 'AI-Inbox';

const MAX_SUMMARY_CONTEXT_CHARS = 24_000;
const MAX_SUMMARY_NOTES = 20;
const ISO_DATE_REGEX = /\b(\d{4}-\d{2}-\d{2})\b/;

async function ensureSafeInboxDirectory(vaultPath: string): Promise<{
  vaultRealPath: string;
  inboxRealPath: string;
}> {
  const vaultRealPath = await realpath(vaultPath);
  const inboxPath = join(vaultRealPath, AI_INBOX_FOLDER);

  await mkdir(inboxPath, { recursive: true });
  const inboxRealPath = await realpath(inboxPath);

  if (!isPathWithinRoot(vaultRealPath, inboxRealPath)) {
    throw new Error(
      `Katalog ${AI_INBOX_FOLDER} wskazuje poza katalog Vault — zapis został zablokowany.`,
    );
  }

  return { vaultRealPath, inboxRealPath };
}

/**
 * Safely creates a NEW Markdown note exclusively inside `<vault>/AI-Inbox/`.
 * Uses `flag: 'wx'` so an existing file can NEVER be overwritten.
 */
export async function createInboxNoteFromTemplate(
  request: CreateInboxNoteRequest,
): Promise<CreateInboxNoteResponse> {
  const config = await readAppConfig();
  if (!config.vaultPath) {
    throw new Error('Najpierw wybierz katalog Obsidian Vault.');
  }

  const title = request.title.trim();
  if (title.length === 0) {
    throw new Error('Podaj tytuł nowej notatki.');
  }

  const template = parseInboxTemplate(request.template);
  const { inboxRealPath } = await ensureSafeInboxDirectory(config.vaultPath);

  const createdAt = new Date().toISOString();
  const tags = normalizeTemplateTags(
    request.tags,
    getDefaultTagsForTemplate(template),
  );
  const sourcePaths = Array.isArray(request.sourcePaths)
    ? request.sourcePaths.filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0,
      )
    : [];

  const markdown = renderInboxTemplateMarkdown({
    template,
    title,
    body: typeof request.body === 'string' ? request.body : '',
    tags,
    sourcePaths,
    periodDays: request.periodDays,
    createdAtIso: createdAt,
  });

  const baseSlug = sanitizeNoteSlug(title);
  let createdFileName: string | null = null;
  let bytesWritten = 0;

  for (let attempt = 1; attempt <= 99; attempt++) {
    const candidateName =
      attempt === 1 ? `${baseSlug}.md` : `${baseSlug}-${attempt}.md`;
    const candidateAbsPath = join(inboxRealPath, candidateName);

    if (!isPathWithinRoot(inboxRealPath, candidateAbsPath)) {
      throw new Error('Nieprawidłowa nazwa pliku docelowego w AI-Inbox.');
    }

    try {
      const buffer = Buffer.from(markdown, 'utf-8');
      await writeFile(candidateAbsPath, buffer, { flag: 'wx' });
      createdFileName = candidateName;
      bytesWritten = buffer.byteLength;
      break;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'EEXIST') {
        continue;
      }
      throw error;
    }
  }

  if (!createdFileName) {
    throw new Error(
      `Nie udało się utworzyć unikalnego pliku w ${AI_INBOX_FOLDER}/ (zbyt wiele kolizji nazw).`,
    );
  }

  const relativePath = posix.join(AI_INBOX_FOLDER, createdFileName);
  await scanVault(config.vaultPath);
  await syncVaultIndex();

  return { relativePath, title, createdAt, bytesWritten };
}

function extractIsoDateString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const match = ISO_DATE_REGEX.exec(value);
  return match ? match[1] : null;
}

function isDateWithinRange(
  dateStr: string,
  fromDateStr: string,
  toDateStr: string,
): boolean {
  return dateStr >= fromDateStr && dateStr <= toDateStr;
}

/**
 * Summarizes daily/recent notes from the last N days using the local LLM,
 * optionally saving the generated report exclusively into `AI-Inbox/`.
 */
export async function summarizeRecentDays(
  request: SummarizeRecentDaysRequest,
): Promise<SummarizeRecentDaysResponse> {
  const config = await readAppConfig();
  if (!config.vaultPath) {
    throw new Error('Najpierw wybierz katalog Obsidian Vault.');
  }

  const periodDays = Math.min(
    90,
    Math.max(1, Math.floor(Number(request.days) || 7)),
  );

  const scanned = await scanVault(config.vaultPath);
  if (!scanned || scanned.files.length === 0) {
    throw new Error('W wybranym Vaulcie nie znaleziono żadnych notatek .md.');
  }

  const now = new Date();
  const dateTo = formatLocalDateIso(now);
  const fromDate = new Date(now);
  fromDate.setDate(fromDate.getDate() - (periodDays - 1));
  const dateFrom = formatLocalDateIso(fromDate);

  const candidateFiles = scanned.files.filter(
    (file) =>
      file.relativePath !== AI_INBOX_FOLDER &&
      !file.relativePath.startsWith(`${AI_INBOX_FOLDER}/`),
  );

  interface DatedNoteCandidate {
    note: VaultNote;
    noteDate: string;
    dateOrigin: 'filename' | 'frontmatter' | 'modified';
  }

  const explicitDated: DatedNoteCandidate[] = [];
  const modifiedFallback: DatedNoteCandidate[] = [];

  for (const file of candidateFiles) {
    const filenameDate = extractIsoDateString(file.relativePath);
    if (filenameDate) {
      if (isDateWithinRange(filenameDate, dateFrom, dateTo)) {
        try {
          const note = await readVaultNote(file.relativePath);
          explicitDated.push({ note, noteDate: filenameDate, dateOrigin: 'filename' });
        } catch {
          // Skip unreadable file
        }
      }
      continue;
    }

    const modifiedDate = file.modifiedAt.slice(0, 10);
    if (isDateWithinRange(modifiedDate, dateFrom, dateTo)) {
      try {
        const note = await readVaultNote(file.relativePath);
        const fmDate =
          extractIsoDateString(note.frontmatter['date']) ??
          extractIsoDateString(note.frontmatter['created']);

        if (fmDate && isDateWithinRange(fmDate, dateFrom, dateTo)) {
          explicitDated.push({ note, noteDate: fmDate, dateOrigin: 'frontmatter' });
        } else {
          modifiedFallback.push({ note, noteDate: modifiedDate, dateOrigin: 'modified' });
        }
      } catch {
        // Skip unreadable file
      }
    }
  }

  const chosen = explicitDated.length > 0 ? explicitDated : modifiedFallback;
  if (chosen.length === 0) {
    throw new Error(
      `Nie znaleziono notatek dziennych ani zmodyfikowanych w okresie ostatnich ${periodDays} dni (${dateFrom} – ${dateTo}).`,
    );
  }

  chosen.sort(
    (a, b) =>
      a.noteDate.localeCompare(b.noteDate) ||
      a.note.relativePath.localeCompare(b.note.relativePath, 'pl'),
  );

  const selected = chosen.slice(-MAX_SUMMARY_NOTES);
  const perNoteBudget = Math.max(
    400,
    Math.floor(MAX_SUMMARY_CONTEXT_CHARS / selected.length),
  );

  const contextBlocks = selected.map(({ note, noteDate }) => {
    const body = note.content.trim();
    const clipped =
      body.length > perNoteBudget
        ? `${body.slice(0, perNoteBudget).trimEnd()}\n[... skrócono ...]`
        : body;
    return `[ŹRÓDŁO: ${note.relativePath} | Data: ${noteDate}]\n${clipped || '(pusta notatka)'}`;
  });

  const systemPrompt = [
    'Jesteś prywatnym, lokalnym asystentem życia i bazy wiedzy Obsidian (Notesistant).',
    'Przygotuj przejrzyste podsumowanie notatek użytkownika wyłącznie w języku polskim.',
    'OBOWIĄZKOWE ZASADY:',
    '1. Opieraj się WYŁĄCZNIE na faktach z dostarczonych notatek — nie wymyślaj wydarzeń ani zadań.',
    '2. Użyj czytelnej struktury Markdown z sekcjami: `## Najważniejsze wydarzenia i postępy`, `## Otwarte zadania i priorytety`, `## Wnioski i obserwacje`.',
    '3. Przy konkretnych punktach odwołuj się do nazw plików źródłowych w formacie Obsidian `[[ścieżka/plik]]` (bez rozszerzenia .md).',
    '4. Nie dopisuj YAML frontmatter ani głównego tytułu `#` — zwróć wyłącznie sekcje `##`.',
  ].join('\n');

  const userPrompt = [
    `Wygeneruj podsumowanie ostatnich ${periodDays} dni (${dateFrom} – ${dateTo}) na podstawie poniższych ${selected.length} notatek:`,
    '',
    contextBlocks.join('\n\n====================\n\n'),
  ].join('\n');

  const summaryBody = await requestLocalChatCompletion(config.llm, [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ]);

  const suggestedTitle = `Podsumowanie ostatnich ${periodDays} dni (${dateTo})`;
  const sources: DailySummarySource[] = selected.map((item) => ({
    relativePath: item.note.relativePath,
    title: item.note.title,
    noteDate: item.noteDate,
    dateOrigin: item.dateOrigin,
  }));

  let savedNote: CreateInboxNoteResponse | null = null;
  if (request.saveToInbox) {
    savedNote = await createInboxNoteFromTemplate({
      template: 'daily-summary',
      title: suggestedTitle,
      body: summaryBody,
      tags: ['ai-inbox', 'podsumowanie'],
      sourcePaths: sources.map((s) => s.relativePath),
      periodDays,
    });
  }

  return {
    periodDays,
    dateFrom,
    dateTo,
    suggestedTitle,
    summaryBody,
    sources,
    savedNote,
  };
}
