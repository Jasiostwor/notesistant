import type { VaultScanResult } from '../../../shared/ipc';
import type { PingState } from '../hooks/useIpcPing';

interface AppHeaderProps {
  vault: VaultScanResult | null;
  pingState: PingState;
  onPing: () => Promise<void>;
  onOpenSettings: () => void;
}

export function AppHeader({
  vault,
  pingState,
  onPing,
  onOpenSettings,
}: AppHeaderProps) {
  const ipcStatusLabel =
    pingState.status === 'success'
      ? `IPC aktywne (${pingState.latencyMs ?? 0} ms)`
      : pingState.status === 'loading'
        ? 'IPC: łączenie...'
        : pingState.status === 'error'
          ? 'IPC: błąd'
          : 'IPC gotowe';

  const statusBadgeClass =
    pingState.status === 'success'
      ? 'rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-ok-fg)]'
      : pingState.status === 'error'
        ? 'rounded-full border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-err-fg)]'
        : 'rounded-full border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]';

  return (
    <header className="app-header flex items-center justify-between gap-4 px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--color-accent)] text-[var(--color-accent-text)]">
          <svg
            aria-hidden="true"
            className="h-4 w-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
          </svg>
        </div>
        <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
          Notesistant
        </span>
        <span className="hidden truncate rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--text-secondary)] sm:inline-block">
          {vault ? `Vault: ${vault.vaultName}` : 'Lokalna baza wiedzy'}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <span aria-live="polite" className={statusBadgeClass}>
          {ipcStatusLabel}
        </span>
        <button
          type="button"
          onClick={() => void onPing()}
          disabled={pingState.status === 'loading'}
          className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-wait disabled:opacity-60"
        >
          Ping Main
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)]"
        >
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5 text-[var(--text-secondary)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
          </svg>
          Ustawienia
        </button>
      </div>
    </header>
  );
}
