import { realpath } from 'node:fs/promises';
import { posix, relative, sep } from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import {
  isIgnoredEntryName,
  isIgnoredRelativePath,
  isMarkdownFile,
} from '../../utils/vaultPathUtils';

const WATCH_DEBOUNCE_MS = 250;

export interface VaultWatcherCallbacks {
  onUpsert: (kind: 'add' | 'change', relativePath: string) => Promise<void>;
  onUnlink: (relativePath: string) => Promise<void>;
}

let watcher: FSWatcher | null = null;
let watchedVaultPath: string | null = null;
const pendingTimers = new Map<string, NodeJS.Timeout>();

function toPosixRelativePath(
  vaultRealPath: string,
  filePath: string,
): string | null {
  const rel = relative(vaultRealPath, filePath);
  if (!rel || rel.startsWith('..') || rel.startsWith(sep)) {
    return null;
  }
  const relPosix = rel.split(sep).join(posix.sep);
  if (isIgnoredRelativePath(relPosix) || !isMarkdownFile(relPosix)) {
    return null;
  }
  return relPosix;
}

export function isVaultWatcherActive(): boolean {
  return watcher !== null;
}

export async function stopVaultWatcher(): Promise<void> {
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();

  if (watcher) {
    const active = watcher;
    watcher = null;
    watchedVaultPath = null;
    try {
      await active.close();
    } catch {
      // Ignore shutdown errors
    }
  }
}

export async function startVaultWatcher(
  vaultPath: string,
  callbacks: VaultWatcherCallbacks,
): Promise<boolean> {
  if (watcher && watchedVaultPath === vaultPath) {
    return true;
  }

  await stopVaultWatcher();

  let vaultRealPath: string;
  try {
    vaultRealPath = await realpath(vaultPath);
  } catch {
    return false;
  }

  const fsWatcher = chokidar.watch(vaultRealPath, {
    ignoreInitial: true,
    persistent: true,
    awaitWriteFinish: {
      stabilityThreshold: 250,
      pollInterval: 100,
    },
    ignored: (targetPath: string) => {
      const rel = relative(vaultRealPath, targetPath);
      if (!rel) {
        return false;
      }
      return rel
        .split(sep)
        .filter(Boolean)
        .some((segment) => isIgnoredEntryName(segment));
    },
  });

  const scheduleUpsert = (kind: 'add' | 'change', absPath: string) => {
    const relPosix = toPosixRelativePath(vaultRealPath, absPath);
    if (!relPosix) {
      return;
    }

    const existing = pendingTimers.get(relPosix);
    if (existing) {
      clearTimeout(existing);
    }

    const timer = setTimeout(() => {
      pendingTimers.delete(relPosix);
      void callbacks.onUpsert(kind, relPosix).catch(() => {
        // File may have been deleted or renamed mid-save
      });
    }, WATCH_DEBOUNCE_MS);

    pendingTimers.set(relPosix, timer);
  };

  fsWatcher.on('add', (absPath) => scheduleUpsert('add', absPath));
  fsWatcher.on('change', (absPath) => scheduleUpsert('change', absPath));
  fsWatcher.on('unlink', (absPath) => {
    const relPosix = toPosixRelativePath(vaultRealPath, absPath);
    if (!relPosix) {
      return;
    }

    const existing = pendingTimers.get(relPosix);
    if (existing) {
      clearTimeout(existing);
      pendingTimers.delete(relPosix);
    }

    void callbacks.onUnlink(relPosix).catch(() => {
      // Ignore transient unlink errors
    });
  });

  watcher = fsWatcher;
  watchedVaultPath = vaultPath;
  return true;
}
