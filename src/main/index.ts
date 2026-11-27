import { join } from 'node:path';
import { app, BrowserWindow, nativeTheme } from 'electron';
import { registerIpcHandlers } from './ipc/registerIpc';
import {
  disposeDesktopIntegration,
  initDesktopIntegration,
  shouldMinimizeToTray,
  showAndFocusMainWindow,
} from './services/desktopService';
import { shutdownIndexService } from './services/indexService';

const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL']);

let mainWindow: BrowserWindow | null = null;
let isQuitting = false;

function getWindowBackgroundColor(): string {
  return nativeTheme.shouldUseDarkColors ? '#14151a' : '#f8f9fb';
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    title: 'Notesistant',
    backgroundColor: getWindowBackgroundColor(),
    webPreferences: {
      preload: join(__dirname, '../preload/preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
    },
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // Minimize to system tray instead of closing when enabled by user
  win.on('close', (event) => {
    if (!isQuitting && shouldMinimizeToTray()) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('closed', () => {
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  // Block unexpected in-app navigation and pop-up windows for security.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedOrigin = isDev
      ? new URL(process.env['ELECTRON_RENDERER_URL'] as string).origin
      : 'file://';
    if (!targetUrl.startsWith(allowedOrigin)) {
      event.preventDefault();
    }
  });

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }

  mainWindow = win;
  return win;
}

app.whenReady().then(async () => {
  registerIpcHandlers();
  createMainWindow();

  await initDesktopIntegration(
    () => {
      if (!mainWindow || mainWindow.isDestroyed()) {
        return createMainWindow();
      }
      return mainWindow;
    },
    () => {
      isQuitting = true;
      app.quit();
    },
  );

  app.on('activate', () => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      createMainWindow();
    } else {
      showAndFocusMainWindow();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  void shutdownIndexService();
});

app.on('will-quit', () => {
  disposeDesktopIntegration();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && !shouldMinimizeToTray()) {
    app.quit();
  }
});
