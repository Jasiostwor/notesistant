import {
  app,
  globalShortcut,
  Menu,
  Tray,
  type BrowserWindow,
} from 'electron';
import {
  IPC_CHANNELS,
  type DesktopConfig,
  type DesktopQuickActionType,
  type DesktopStatus,
} from '../../shared/ipc';
import { createTrayIconImage } from '../utils/trayIcon';
import { readAppConfig, updateAppConfig } from './configService';

let tray: Tray | null = null;
let currentDesktopConfig: DesktopConfig = {
  globalShortcut: 'CommandOrControl+Shift+Space',
  minimizeToTray: true,
};
let registeredAccelerator: string | null = null;
let shortcutError: string | null = null;
let mainWindowGetter: (() => BrowserWindow | null) | null = null;
let quitCallback: (() => void) | null = null;

function sendQuickActionToRenderer(
  win: BrowserWindow,
  action: DesktopQuickActionType,
): void {
  if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send(IPC_CHANNELS.DESKTOP_QUICK_ACTION, { action });
  }
}

export function showAndFocusMainWindow(
  quickAction?: DesktopQuickActionType,
): void {
  const win = mainWindowGetter?.();
  if (!win || win.isDestroyed()) {
    return;
  }

  if (win.isMinimized()) {
    win.restore();
  }
  if (process.platform === 'darwin') {
    app.show();
  }
  win.show();
  win.focus();

  if (quickAction) {
    sendQuickActionToRenderer(win, quickAction);
  }
}

export function toggleMainWindowVisibility(): void {
  const win = mainWindowGetter?.();
  if (!win || win.isDestroyed()) {
    return;
  }

  if (win.isVisible() && win.isFocused()) {
    win.hide();
  } else {
    showAndFocusMainWindow('focus-chat');
  }
}

function registerShortcut(accelerator: string): void {
  if (registeredAccelerator) {
    try {
      globalShortcut.unregister(registeredAccelerator);
    } catch {
      // Ignore cleanup errors
    }
    registeredAccelerator = null;
  }

  shortcutError = null;
  const trimmed = accelerator.trim();
  if (trimmed.length === 0) {
    return;
  }

  try {
    const ok = globalShortcut.register(trimmed, () => {
      toggleMainWindowVisibility();
    });
    if (ok) {
      registeredAccelerator = trimmed;
    } else {
      shortcutError = `Nie udało się zarejestrować skrótu „${trimmed}” (może być zajęty przez inną aplikację).`;
    }
  } catch (error) {
    shortcutError =
      error instanceof Error
        ? `Nieprawidłowy format skrótu „${trimmed}”: ${error.message}`
        : `Nieprawidłowy skrót globalny „${trimmed}”.`;
  }
}

function rebuildTrayMenu(): void {
  if (!tray || tray.isDestroyed()) {
    return;
  }

  const shortcutLabel = registeredAccelerator
    ? ` (${registeredAccelerator})`
    : '';

  const menu = Menu.buildFromTemplate([
    {
      label: `Pokaż / Ukryj Notesistant${shortcutLabel}`,
      click: () => toggleMainWindowVisibility(),
    },
    {
      label: 'Szybkie pytanie do asystenta',
      click: () => showAndFocusMainWindow('focus-chat'),
    },
    {
      label: 'Podsumuj ostatnie dni (AI-Inbox)',
      click: () => showAndFocusMainWindow('open-summary'),
    },
    { type: 'separator' },
    {
      label: 'Zakończ Notesistant',
      click: () => {
        quitCallback?.();
      },
    },
  ]);

  tray.setContextMenu(menu);
}

function ensureTray(): void {
  if (tray && !tray.isDestroyed()) {
    rebuildTrayMenu();
    return;
  }

  try {
    tray = new Tray(createTrayIconImage());
    tray.setToolTip('Notesistant — Lokalny Asystent AI');
    tray.on('click', () => {
      if (process.platform !== 'darwin') {
        toggleMainWindowVisibility();
      }
    });
    tray.on('double-click', () => {
      showAndFocusMainWindow('focus-chat');
    });
    rebuildTrayMenu();
  } catch {
    tray = null;
  }
}

export async function initDesktopIntegration(
  getMainWindow: () => BrowserWindow | null,
  requestQuit: () => void,
): Promise<DesktopStatus> {
  mainWindowGetter = getMainWindow;
  quitCallback = requestQuit;

  const config = await readAppConfig();
  currentDesktopConfig = config.desktop;

  registerShortcut(currentDesktopConfig.globalShortcut);
  ensureTray();
  rebuildTrayMenu();

  return getDesktopStatus();
}

export function getDesktopStatus(): DesktopStatus {
  return {
    globalShortcut: currentDesktopConfig.globalShortcut,
    minimizeToTray: currentDesktopConfig.minimizeToTray,
    shortcutRegistered: registeredAccelerator !== null,
    shortcutError,
    trayActive: tray !== null && !tray.isDestroyed(),
  };
}

export async function saveDesktopConfig(
  nextConfig: DesktopConfig,
): Promise<DesktopStatus> {
  const sanitized: DesktopConfig = {
    globalShortcut: nextConfig.globalShortcut.trim(),
    minimizeToTray: Boolean(nextConfig.minimizeToTray),
  };

  const updated = await updateAppConfig({ desktop: sanitized });
  currentDesktopConfig = updated.desktop;

  registerShortcut(currentDesktopConfig.globalShortcut);
  ensureTray();
  rebuildTrayMenu();

  return getDesktopStatus();
}

export function shouldMinimizeToTray(): boolean {
  return (
    currentDesktopConfig.minimizeToTray &&
    tray !== null &&
    !tray.isDestroyed()
  );
}

export function disposeDesktopIntegration(): void {
  try {
    globalShortcut.unregisterAll();
  } catch {
    // Ignore shutdown errors
  }
  registeredAccelerator = null;

  if (tray && !tray.isDestroyed()) {
    tray.destroy();
  }
  tray = null;
}
