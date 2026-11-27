import type { IndexStatus, VaultScanResult } from '../../../../shared/ipc';

interface VaultIndexSectionProps {
  vault: VaultScanResult | null;
  indexStatus: IndexStatus;
  onSelectVaultFolder: () => Promise<void>;
  onRebuildIndex: () => Promise<void>;
}

export function VaultIndexSection({
  vault,
  indexStatus,
  onSelectVaultFolder,
  onRebuildIndex,
}: VaultIndexSectionProps) {
  const isIndexing = indexStatus.state === 'indexing';

  return (
    <section className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            Katalog Obsidian Vault (zapis tylko w AI-Inbox/)
          </p>
          <p className="mt-1 break-all font-mono text-[0.75rem] text-[var(--text-secondary)]">
            {vault ? vault.vaultPath : 'Nie wybrano jeszcze folderu Vault'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onSelectVaultFolder()}
          className="shrink-0 cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)]"
        >
          {vault ? 'Zmień folder' : 'Wybierz folder'}
        </button>
      </div>

      <div className="border-t border-[var(--border-default)] pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 text-xs">
            <p className="font-semibold text-[var(--text-primary)]">
              Lokalny indeks SQLite (FTS5 + Wektory)
            </p>
            <p
              role="status"
              aria-live="polite"
              className="mt-0.5 text-[0.75rem] text-[var(--text-secondary)]"
            >
              {isIndexing
                ? `Indeksowanie: ${indexStatus.progressCurrent} / ${indexStatus.progressTotal}`
                : `Notatki: ${indexStatus.totalNotes} · Sekcje (##): ${indexStatus.totalChunks} · Embeddingi: ${indexStatus.embeddedChunks} · Obserwator: ${indexStatus.watcherActive ? 'aktywny' : 'nieaktywny'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onRebuildIndex()}
            disabled={!vault || isIndexing}
            className="shrink-0 cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isIndexing ? 'Indeksowanie...' : 'Przebuduj indeks'}
          </button>
        </div>

        {isIndexing && (
          <div className="mt-2">
            <progress
              aria-label="Postęp indeksowania Vaulta"
              className="w-full"
              max={
                indexStatus.progressTotal > 0
                  ? indexStatus.progressTotal
                  : undefined
              }
              value={
                indexStatus.progressTotal > 0
                  ? indexStatus.progressCurrent
                  : undefined
              }
            />
          </div>
        )}

        {indexStatus.error && (
          <p className="mt-2 text-[0.75rem] text-[var(--status-warn-fg)]">
            {indexStatus.error}
          </p>
        )}
      </div>
    </section>
  );
}
