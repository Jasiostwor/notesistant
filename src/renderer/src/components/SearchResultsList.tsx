import type { SearchMatchSource, VaultSearchResult } from '../../../shared/ipc';

interface SearchResultsListProps {
  query: string;
  results: VaultSearchResult[];
  isSearching: boolean;
  error: string | null;
  selectedPath: string | null;
  onSelectNote: (relativePath: string) => void;
}

const MATCH_SOURCE_LABELS: Record<SearchMatchSource, string> = {
  title: 'Tytuł',
  tag: 'Tag',
  content: 'Treść',
};

export function SearchResultsList({
  query,
  results,
  isSearching,
  error,
  selectedPath,
  onSelectNote,
}: SearchResultsListProps) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-2 py-1 text-[0.6875rem] font-medium text-[var(--text-muted)]">
        <span>
          {isSearching
            ? 'Przeszukiwanie notatek...'
            : `Wyniki: ${results.length}`}
        </span>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] p-2.5 text-xs text-[var(--status-err-fg)]"
        >
          {error}
        </div>
      )}

      {!isSearching && !error && results.length === 0 && (
        <p className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3 text-xs text-[var(--text-secondary)]">
          Brak notatek pasujących do frazy „{query}”.
        </p>
      )}

      <ul className="space-y-1">
        {results.map((result) => {
          const isSelected = result.relativePath === selectedPath;
          return (
            <li key={result.relativePath}>
              <button
                type="button"
                onClick={() => onSelectNote(result.relativePath)}
                aria-current={isSelected ? 'page' : undefined}
                className={`flex w-full cursor-pointer flex-col gap-1 rounded-lg border p-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--color-accent)] ${
                  isSelected
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                    : 'border-transparent bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="tree-label text-xs font-semibold text-[var(--text-primary)]">
                    {result.title}
                  </span>
                  <span className="flex shrink-0 flex-wrap gap-1">
                    {result.matchSources.map((source) => (
                      <span
                        key={source}
                        className="rounded bg-[var(--surface-panel)] px-1.5 py-0.5 text-[0.625rem] font-medium text-[var(--text-secondary)]"
                      >
                        {MATCH_SOURCE_LABELS[source]}
                      </span>
                    ))}
                  </span>
                </div>

                {result.folder && (
                  <span className="tree-label font-mono text-[0.6875rem] text-[var(--text-muted)]">
                    {result.folder}
                  </span>
                )}

                {result.snippet && (
                  <p className="line-clamp-2 text-[0.75rem] leading-snug text-[var(--text-secondary)]">
                    {result.snippet}
                  </p>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
