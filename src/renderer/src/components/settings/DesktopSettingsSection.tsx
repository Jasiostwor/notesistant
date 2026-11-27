import type { DesktopStatus } from '../../../../shared/ipc';

interface DesktopSettingsSectionProps {
  desktopStatus: DesktopStatus;
  globalShortcut: string;
  minimizeToTray: boolean;
  onChangeShortcut: (shortcut: string) => void;
  onChangeMinimizeToTray: (enabled: boolean) => void;
}

export function DesktopSettingsSection({
  desktopStatus,
  globalShortcut,
  minimizeToTray,
  onChangeShortcut,
  onChangeMinimizeToTray,
}: DesktopSettingsSectionProps) {
  return (
    <section className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-[var(--text-primary)]">
          Funkcje systemowe (Skrót globalny i Zasobnik Tray)
        </p>
        <span className="rounded-md border border-[var(--border-default)] bg-[var(--surface-panel)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--text-secondary)]">
          Tray: {desktopStatus.trayActive ? 'aktywny' : 'nieaktywny'} · Skrót:{' '}
          {desktopStatus.shortcutRegistered ? 'aktywny' : 'nieaktywny'}
        </span>
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="desktop-global-shortcut"
            className="text-xs font-medium text-[var(--text-primary)]"
          >
            Skrót globalny szybkiego wywołania asystenta
          </label>
          <button
            type="button"
            onClick={() => onChangeShortcut('CommandOrControl+Shift+Space')}
            className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-panel)] px-2 py-0.5 text-[0.6875rem] text-[var(--text-secondary)] hover:border-[var(--color-accent)]"
          >
            Domyślny (Cmd/Ctrl+Shift+Space)
          </button>
        </div>
        <input
          id="desktop-global-shortcut"
          name="globalShortcut"
          type="text"
          value={globalShortcut}
          onChange={(event) => onChangeShortcut(event.target.value)}
          placeholder="Np. CommandOrControl+Shift+Space (puste = wyłączony)"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-describedby="desktop-shortcut-help"
          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-panel)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
        />
        <p
          id="desktop-shortcut-help"
          className="text-[0.75rem] text-[var(--text-muted)]"
        >
          Wywołuje okno aplikacji i ustawia kursor w czacie z dowolnego miejsca
          w systemie.
        </p>
        {desktopStatus.shortcutError && (
          <p className="text-[0.75rem] text-[var(--status-warn-fg)]">
            {desktopStatus.shortcutError}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2">
        <input
          id="desktop-minimize-tray"
          name="minimizeToTray"
          type="checkbox"
          checked={minimizeToTray}
          onChange={(event) => onChangeMinimizeToTray(event.target.checked)}
        />
        <label
          htmlFor="desktop-minimize-tray"
          className="cursor-pointer text-xs text-[var(--text-primary)]"
        >
          Minimalizuj do zasobnika systemowego (Tray) przy zamykaniu okna
        </label>
      </div>
    </section>
  );
}
