import type {
  ChatContextMode,
  IndexStatus,
  VaultNote,
} from '../../../../shared/ipc';

interface ChatContextBarProps {
  contextMode: ChatContextMode;
  searchQuery: string;
  activeNote: VaultNote | null;
  indexStatus: IndexStatus;
  onChangeMode: (mode: ChatContextMode) => void;
  onChangeSearchQuery: (query: string) => void;
}

const CONTEXT_OPTIONS: Array<{
  id: string;
  value: ChatContextMode;
  label: string;
}> = [
  { id: 'ctx-rag', value: 'rag', label: 'RAG (Auto)' },
  { id: 'ctx-active-note', value: 'active-note', label: 'Notatka' },
  { id: 'ctx-vault-search', value: 'vault-search', label: 'Fraza' },
];

export function ChatContextBar({
  contextMode,
  searchQuery,
  activeNote,
  indexStatus,
  onChangeMode,
  onChangeSearchQuery,
}: ChatContextBarProps) {
  const hasHybridEmbeddings =
    Boolean(indexStatus.embeddingModel) && indexStatus.embeddedChunks > 0;

  return (
    <div className="border-b border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2.5">
      <fieldset className="border-0 p-0">
        <legend className="mb-1.5 text-[0.6875rem] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Kontekst notatek
        </legend>
        <div className="grid grid-cols-3 gap-1">
          {CONTEXT_OPTIONS.map((option) => (
            <label
              key={option.value}
              htmlFor={option.id}
              className={`flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-1.5 text-[0.75rem] font-medium transition-colors ${
                contextMode === option.value
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                  : 'border-[var(--border-default)] bg-[var(--surface-panel)] text-[var(--text-secondary)]'
              }`}
            >
              <input
                id={option.id}
                type="radio"
                name="chatContextMode"
                value={option.value}
                checked={contextMode === option.value}
                onChange={() => onChangeMode(option.value)}
                className="shrink-0"
              />
              <span className="truncate">{option.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {contextMode === 'rag' ? (
        <p className="mt-2 truncate text-[0.75rem] text-[var(--text-secondary)]">
          {indexStatus.state === 'indexing'
            ? `Aktualizacja indeksu SQLite (${indexStatus.progressCurrent}/${indexStatus.progressTotal})...`
            : hasHybridEmbeddings
              ? `Hybrid Search (FTS5 + Wektory · ${indexStatus.totalChunks} sekcji)`
              : `Indeks SQLite FTS5 (${indexStatus.totalChunks} sekcji · automatyczny dobór 3–5 fragmentów)`}
        </p>
      ) : contextMode === 'active-note' ? (
        <p className="mt-2 truncate text-[0.75rem] text-[var(--text-secondary)]">
          {activeNote ? (
            <>
              Plik:{' '}
              <code className="font-mono text-[0.7rem] text-[var(--text-primary)]">
                {activeNote.relativePath}
              </code>
            </>
          ) : (
            'Otwórz notatkę, aby dołączyć ją jako kontekst.'
          )}
        </p>
      ) : (
        <div className="mt-2">
          <label htmlFor="chat-context-phrase" className="sr-only">
            Opcjonalna fraza wyszukiwania w plikach Vaulta
          </label>
          <input
            id="chat-context-phrase"
            type="search"
            value={searchQuery}
            onChange={(event) => onChangeSearchQuery(event.target.value)}
            placeholder="Fraza wyszukiwania (puste = użyj pytania)..."
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-panel)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        </div>
      )}
    </div>
  );
}
