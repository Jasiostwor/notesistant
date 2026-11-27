import { useEffect, useState, type KeyboardEvent } from 'react';
import type {
  IndexStatus,
  VaultScanResult,
  VaultSearchResult,
} from '../../../shared/ipc';
import { SearchResultsList } from './SearchResultsList';
import { VaultTree } from './VaultTree';

interface SidebarPanelProps {
  vault: VaultScanResult | null;
  vaultError: string | null;
  isScanning: boolean;
  selectedPath: string | null;
  indexStatus: IndexStatus;
  onSelectFolder: () => Promise<void>;
  onRefreshVault: () => Promise<void>;
  onSelectNote: (relativePath: string) => void;
}

function formatPolishNoteCount(count: number): string {
  if (count === 1) {
    return '1 notatka';
  }
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${count} notatki`;
  }
  return `${count} notatek`;
}

export function SidebarPanel({
  vault,
  vaultError,
  isScanning,
  selectedPath,
  indexStatus,
  onSelectFolder,
  onRefreshVault,
  onSelectNote,
}: SidebarPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<VaultSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const trimmedQuery = searchQuery.trim();
  const isSearchMode = trimmedQuery.length > 0 && vault !== null;

  useEffect(() => {
    setSearchQuery('');
    setSearchResults([]);
    setSearchError(null);
  }, [vault?.vaultPath]);

  useEffect(() => {
    if (!vault || trimmedQuery.length === 0) {
      setSearchResults([]);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    setSearchError(null);

    const timer = window.setTimeout(() => {
      void window.api.vault
        .search({ query: trimmedQuery, limit: 60 })
        .then((results) => {
          if (!cancelled) {
            setSearchResults(results);
            setIsSearching(false);
          }
        })
        .catch((error: unknown) => {
          if (!cancelled) {
            setSearchError(
              error instanceof Error
                ? error.message
                : 'Nie udało się przeszukać notatek.',
            );
            setIsSearching(false);
          }
        });
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmedQuery, vault]);

  const handleSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape' && searchQuery.length > 0) {
      event.preventDefault();
      setSearchQuery('');
    }
  };

  return (
    <aside
      className="app-sidebar flex flex-col"
      aria-label="Nawigacja i pliki Vaulta"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <svg
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--color-accent)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
          <h2 className="tree-label text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            {vault ? vault.vaultName : 'Eksplorator Vaulta'}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {vault && (
            <button
              type="button"
              onClick={() => void onRefreshVault()}
              disabled={isScanning}
              aria-label="Odśwież strukturę Vaulta"
              className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] p-1.5 text-[var(--text-secondary)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--text-primary)] disabled:cursor-wait disabled:opacity-50"
            >
              <svg
                aria-hidden="true"
                className={`h-3.5 w-3.5 ${isScanning ? 'animate-spin' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={() => void onSelectFolder()}
            disabled={isScanning}
            className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-wait disabled:opacity-50"
          >
            {vault ? 'Zmień' : 'Otwórz'}
          </button>
        </div>
      </div>

      <search className="border-b border-[var(--border-default)] p-2.5">
        <label htmlFor="vault-search-input" className="sr-only">
          Szukaj notatek po tytule, tagach lub treści
        </label>
        <div className="relative flex items-center">
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute start-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            id="vault-search-input"
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            onKeyDown={handleSearchKeyDown}
            disabled={!vault}
            placeholder={
              vault
                ? 'Szukaj po tytule, tagu lub treści...'
                : 'Wybierz Vault, aby szukać...'
            }
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] py-1.5 pe-7 ps-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-not-allowed disabled:opacity-60"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Wyczyść wyszukiwanie"
              className="absolute end-1.5 cursor-pointer rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
            >
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
              </svg>
            </button>
          )}
        </div>
      </search>

      <nav
        aria-label={isSearchMode ? 'Wyniki wyszukiwania' : 'Drzewo plików Vaulta'}
        className="pane-scroll flex-1 p-2"
      >
        {vaultError && (
          <div
            role="alert"
            className="mb-2 rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] p-3 text-xs text-[var(--status-err-fg)]"
          >
            <p className="font-semibold">Błąd dostępu do Vaulta</p>
            <p className="mt-1 leading-relaxed">{vaultError}</p>
          </div>
        )}

        {!vault ? (
          <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)] p-4">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Brak podłączonego folderu
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Wskaż lokalny folder Obsidian Vault, aby bezpiecznie przeglądać
              notatki{' '}
              <code className="rounded bg-[var(--surface-panel)] px-1 py-0.5 font-mono text-[0.6875rem]">
                .md
              </code>
              .
            </p>
            <button
              type="button"
              onClick={() => void onSelectFolder()}
              disabled={isScanning}
              className="btn-primary mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium disabled:cursor-wait disabled:opacity-60"
            >
              Wybierz folder Vault
            </button>
          </div>
        ) : isSearchMode ? (
          <SearchResultsList
            query={trimmedQuery}
            results={searchResults}
            isSearching={isSearching}
            error={searchError}
            selectedPath={selectedPath}
            onSelectNote={onSelectNote}
          />
        ) : vault.totalNotes === 0 ? (
          <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-4 text-xs text-[var(--text-secondary)]">
            <p className="font-semibold text-[var(--text-primary)]">
              Brak plików Markdown
            </p>
            <p className="mt-1 leading-relaxed">
              W wybranym katalogu nie znaleziono żadnych plików{' '}
              <code className="font-mono">.md</code> (pomijane są foldery
              ukryte, <code className="font-mono">.obsidian</code>,{' '}
              <code className="font-mono">.git</code>,{' '}
              <code className="font-mono">.trash</code>).
            </p>
          </div>
        ) : (
          <VaultTree
            nodes={vault.tree}
            selectedPath={selectedPath}
            onSelectNote={onSelectNote}
          />
        )}
      </nav>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] px-3.5 py-2 text-[0.6875rem] text-[var(--text-muted)]">
        <span className="tree-label">
          {vault ? (
            indexStatus.state === 'indexing' ? (
              `Indeksowanie (${indexStatus.progressCurrent}/${indexStatus.progressTotal})...`
            ) : (
              `${formatPolishNoteCount(vault.totalNotes)} · ${indexStatus.totalChunks} sekcji${indexStatus.watcherActive ? ' · Auto' : ''}`
            )
          ) : (
            'Nie wybrano Vaulta'
          )}
        </span>
        <span className="shrink-0 rounded border border-[var(--border-default)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-medium text-[var(--text-secondary)]">
          AI-Inbox zapis
        </span>
      </div>
    </aside>
  );
}
