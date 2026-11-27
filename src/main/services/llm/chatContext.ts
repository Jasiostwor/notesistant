import type {
  ChatContextSource,
  ChatHistoryMessage,
  FrontmatterValue,
  LlmChatStartRequest,
  RagChunkMatch,
  VaultNote,
} from '../../../shared/ipc';
import { extractSearchKeywords } from '../../utils/textUtils';
import { hybridSearchChunks } from '../indexService';
import { readVaultNote, searchVaultNotes } from '../vaultService';

const MAX_TOTAL_CONTEXT_CHARS = 24_000;
const MAX_SEARCH_CONTEXT_NOTES = 5;
const MAX_RAG_CHUNKS = 5;
const MAX_HISTORY_MESSAGES = 8;

function formatContextBlock(params: {
  sourceHeader: string;
  frontmatter: Record<string, FrontmatterValue>;
  tags: string[];
  body: string;
  maxChars: number;
  maxFrontmatterKeys: number;
  emptyPlaceholder: string;
}): { text: string; truncated: boolean } {
  const headerLines: string[] = [params.sourceHeader];

  const entries = Object.entries(params.frontmatter);
  if (entries.length > 0) {
    const summary = entries
      .slice(0, params.maxFrontmatterKeys)
      .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
      .join(', ');
    headerLines.push(`Metadane YAML: ${summary}`);
  }

  if (params.tags.length > 0) {
    headerLines.push(`Tagi: ${params.tags.map((tag) => `#${tag}`).join(' ')}`);
  }

  const prefix = `${headerLines.join('\n')}\n---\n`;
  const remaining = Math.max(200, params.maxChars - prefix.length);
  const trimmedBody = params.body.trim();

  if (trimmedBody.length <= remaining) {
    return {
      text: `${prefix}${trimmedBody || params.emptyPlaceholder}`,
      truncated: false,
    };
  }

  return {
    text: `${prefix}${trimmedBody.slice(0, remaining).trimEnd()}\n[... fragment skrócony ze względu na limit kontekstu ...]`,
    truncated: true,
  };
}

function formatRagChunk(
  chunk: RagChunkMatch,
  maxChars: number,
): { text: string; truncated: boolean } {
  const sectionLabel = chunk.heading ? ` | Sekcja: ${chunk.heading}` : '';
  return formatContextBlock({
    sourceHeader: `[ŹRÓDŁO: ${chunk.relativePath}${sectionLabel}]`,
    frontmatter: chunk.frontmatter,
    tags: chunk.tags,
    body: chunk.content,
    maxChars,
    maxFrontmatterKeys: 8,
    emptyPlaceholder: '(pusty fragment)',
  });
}

function formatFullNote(
  note: VaultNote,
  maxChars: number,
): { text: string; truncated: boolean } {
  return formatContextBlock({
    sourceHeader: `[ŹRÓDŁO: ${note.relativePath}]`,
    frontmatter: note.frontmatter,
    tags: note.tags,
    body: note.content,
    maxChars,
    maxFrontmatterKeys: 12,
    emptyPlaceholder: '(notatka bez treści)',
  });
}

async function resolveVaultSearchNotes(
  question: string,
  explicitPhrase: string,
): Promise<VaultNote[]> {
  const scoreByPath = new Map<string, number>();

  const accumulate = (
    results: Awaited<ReturnType<typeof searchVaultNotes>>,
    weight: number,
  ) => {
    results.forEach((item, index) => {
      const rankBonus = Math.max(1, 20 - index);
      scoreByPath.set(
        item.relativePath,
        (scoreByPath.get(item.relativePath) ?? 0) + weight * rankBonus,
      );
    });
  };

  if (explicitPhrase.length > 0) {
    accumulate(
      await searchVaultNotes(explicitPhrase, MAX_SEARCH_CONTEXT_NOTES),
      5,
    );
  } else {
    accumulate(await searchVaultNotes(question, MAX_SEARCH_CONTEXT_NOTES), 4);

    if (scoreByPath.size < MAX_SEARCH_CONTEXT_NOTES) {
      const keywords = extractSearchKeywords(question);
      for (const keyword of keywords) {
        const keywordMatches = await searchVaultNotes(keyword, 8);
        accumulate(keywordMatches, 2);
        if (keywordMatches.length === 0 && keyword.length >= 6) {
          const stem = keyword.slice(0, Math.max(4, keyword.length - 2));
          accumulate(await searchVaultNotes(stem, 6), 1);
        }
      }
    }
  }

  const topPaths = Array.from(scoreByPath.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_SEARCH_CONTEXT_NOTES)
    .map(([relativePath]) => relativePath);

  if (topPaths.length === 0) {
    throw new Error(
      explicitPhrase.length > 0
        ? `Nie znaleziono notatek pasujących do frazy „${explicitPhrase}”. Zmień frazę wyszukiwania lub przełącz kontekst na „RAG (Auto)”.`
        : 'Nie znaleziono w Vaulcie notatek pasujących do pytania. Wpisz frazę wyszukiwania lub przełącz kontekst na „RAG (Auto)”.',
    );
  }

  const notes: VaultNote[] = [];
  for (const relativePath of topPaths) {
    try {
      notes.push(await readVaultNote(relativePath));
    } catch {
      // Ignore individual unreadable note if another succeeded
    }
  }

  if (notes.length === 0) {
    throw new Error('Nie udało się odczytać dopasowanych notatek z Vaulta.');
  }
  return notes;
}

export async function resolveChatContext(
  request: LlmChatStartRequest,
): Promise<{ contextBlock: string; sources: ChatContextSource[] }> {
  if (request.contextMode === 'rag') {
    const matches = await hybridSearchChunks(request.question, {
      topK: MAX_RAG_CHUNKS,
    });
    if (matches.length === 0) {
      throw new Error(
        'Indeks RAG nie znalazł w Vaulcie fragmentów pasujących do tego pytania. Spróbuj użyć innych słów kluczowych lub przełącz tryb na „Notatka”.',
      );
    }

    const perChunkBudget = Math.floor(MAX_TOTAL_CONTEXT_CHARS / matches.length);
    const formattedBlocks: string[] = [];
    const sources: ChatContextSource[] = [];

    for (const chunk of matches) {
      const formatted = formatRagChunk(chunk, perChunkBudget);
      formattedBlocks.push(formatted.text);
      sources.push({
        relativePath: chunk.relativePath,
        title: chunk.title,
        heading: chunk.heading || null,
        matchType: chunk.matchType,
        truncated: formatted.truncated,
      });
    }

    return {
      contextBlock: formattedBlocks.join('\n\n====================\n\n'),
      sources,
    };
  }

  const notes: VaultNote[] =
    request.contextMode === 'active-note'
      ? await (async () => {
          if (!request.activeNotePath) {
            throw new Error(
              'Brak otwartej notatki. Wybierz notatkę w panelu po lewej lub przełącz kontekst na „RAG (Auto)” albo „Fraza”.',
            );
          }
          return [await readVaultNote(request.activeNotePath)];
        })()
      : await resolveVaultSearchNotes(
          request.question,
          (request.searchQuery ?? '').trim(),
        );

  const perNoteBudget = Math.floor(MAX_TOTAL_CONTEXT_CHARS / notes.length);
  const formattedBlocks: string[] = [];
  const sources: ChatContextSource[] = [];

  for (const note of notes) {
    const formatted = formatFullNote(note, perNoteBudget);
    formattedBlocks.push(formatted.text);
    sources.push({
      relativePath: note.relativePath,
      title: note.title,
      heading: null,
      matchType: 'direct',
      truncated: formatted.truncated,
    });
  }

  return {
    contextBlock: formattedBlocks.join('\n\n====================\n\n'),
    sources,
  };
}

export function buildSystemPrompt(contextBlock: string): string {
  return [
    'Jesteś prywatnym, lokalnym asystentem bazy wiedzy Obsidian (Notesistant).',
    'OBOWIĄZKOWE ZASADY:',
    '1. Odpowiadaj WYŁĄCZNIE po polsku, jasno, rzeczowo i zwięźle.',
    '2. Opieraj swoją odpowiedź WYŁĄCZNIE na informacjach zawartych w sekcji „DOSTARCZONE NOTATKI” poniżej. Nie dopowiadaj wiedzy spoza notatek i nie zgaduj.',
    '3. Jeśli w dostarczonych notatkach brakuje informacji do odpowiedzi na pytanie użytkownika, odpowiedz wprost: „W dostarczonych notatkach nie znalazłem informacji na ten temat.”',
    '4. Zawsze podawaj dokładne nazwy plików źródłowych (np. `folder/notatka.md`, identyczne z nagłówkami `[ŹRÓDŁO: ...]`), na których opierasz swoją odpowiedź. Jeśli pytanie dotyczy wielu notatek, połącz fakty ze wszystkich właściwych źródeł.',
    '5. BEZPIECZNE AKCJE (WYŁĄCZNIE NA WYRAŹNĄ PROŚBĘ UŻYTKOWNIKA): Jeśli użytkownik poprosi o zapisanie nowej notatki w `AI-Inbox/` lub podsumowanie ostatnich N dni, możesz na końcu odpowiedzi dodać pojedynczy blok JSON do zatwierdzenia przez użytkownika:',
    '```notesistant-action',
    '{"tool":"create_inbox_note","template":"note","title":"Tytuł notatki","tags":["ai-inbox"],"body":"Treść w Markdown"}',
    '```',
    'lub dla podsumowania ostatnich dni:',
    '```notesistant-action',
    '{"tool":"summarize_recent_days","days":7}',
    '```',
    'Nigdy nie sugeruj modyfikacji istniejących notatek użytkownika — zapis odbywa się wyłącznie jako nowy plik w `AI-Inbox/` po zatwierdzeniu w UI.',
    '',
    '=== DOSTARCZONE NOTATKI ===',
    contextBlock,
    '=== KONIEC DOSTARCZONYCH NOTATEK ===',
  ].join('\n');
}

export function sanitizeChatHistory(
  history: ChatHistoryMessage[],
): ChatHistoryMessage[] {
  if (!Array.isArray(history)) {
    return [];
  }
  return history
    .filter(
      (msg) =>
        (msg.role === 'user' || msg.role === 'assistant') &&
        typeof msg.content === 'string' &&
        msg.content.trim().length > 0,
    )
    .slice(-MAX_HISTORY_MESSAGES)
    .map((msg) => ({
      role: msg.role,
      content: msg.content.slice(0, 3_000),
    }));
}
