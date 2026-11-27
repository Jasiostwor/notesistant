import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { BrowserWindow } from 'electron';
import {
  IPC_CHANNELS,
  type IndexStatus,
  type RagChunkMatch,
  type VaultChangedEvent,
} from '../../shared/ipc';
import { readAppConfig } from './configService';
import { executeHybridSearch } from './index/hybridSearch';
import {
  clearIndexTables,
  closeIndexDatabase,
  deleteNoteFromDb,
  ensureIndexDatabase,
  getIndexCounts,
  getMetaValue,
  listIndexedNotes,
  saveChunkEmbeddingsBatch,
  selectChunksMissingEmbeddings,
  upsertNoteInDb,
} from './index/indexDb';
import {
  isVaultWatcherActive,
  startVaultWatcher,
  stopVaultWatcher,
} from './index/vaultWatcher';
import { requestLocalEmbeddings } from './llmHttp';
import { readVaultNote, scanVault } from './vaultService';

export { splitMarkdownIntoSections } from '../utils/markdownParser';

const EMBEDDING_BATCH_SIZE = 12;

let activeSyncPromise: Promise<IndexStatus> | null = null;

let currentStatus: IndexStatus = {
  state: 'idle',
  vaultPath: null,
  totalNotes: 0,
  totalChunks: 0,
  embeddedChunks: 0,
  embeddingModel: null,
  watcherActive: false,
  progressCurrent: 0,
  progressTotal: 0,
  lastIndexedAt: null,
  error: null,
};

function broadcastToWindows<T>(channel: string, payload: T): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function updateAndBroadcastStatus(
  database: DatabaseSync,
  overrides?: Partial<IndexStatus>,
): IndexStatus {
  const embeddingModel =
    overrides?.embeddingModel !== undefined
      ? overrides.embeddingModel
      : currentStatus.embeddingModel;
  const counts = getIndexCounts(database, embeddingModel);

  currentStatus = {
    ...currentStatus,
    ...overrides,
    ...counts,
    watcherActive: isVaultWatcherActive(),
  };

  broadcastToWindows(IPC_CHANNELS.INDEX_STATUS, currentStatus);
  return currentStatus;
}

async function generateMissingEmbeddings(
  database: DatabaseSync,
  onlyChunkIds?: number[],
): Promise<string | null> {
  const config = await readAppConfig();
  const embeddingModel = config.llm.embeddingModel.trim();
  if (!embeddingModel || !config.llm.baseUrl.trim()) {
    return null;
  }

  const rows = selectChunksMissingEmbeddings(
    database,
    embeddingModel,
    onlyChunkIds,
  );
  if (rows.length === 0) {
    return null;
  }

  try {
    for (let i = 0; i < rows.length; i += EMBEDDING_BATCH_SIZE) {
      const batch = rows.slice(i, i + EMBEDDING_BATCH_SIZE);
      const inputs = batch.map((row) => {
        const headingPart = row.heading ? ` | Sekcja: ${row.heading}` : '';
        return `Tytuł: ${row.title}${headingPart}\n${row.content}`;
      });

      const vectors = await requestLocalEmbeddings(config.llm, inputs);
      if (!vectors || vectors.length !== batch.length) {
        return null;
      }

      saveChunkEmbeddingsBatch(
        database,
        embeddingModel,
        batch.map((row, idx) => ({ chunkId: row.id, vector: vectors[idx] })),
      );

      updateAndBroadcastStatus(database, {
        embeddingModel,
        progressCurrent: Math.min(rows.length, i + batch.length),
        progressTotal: rows.length,
      });
    }
    return null;
  } catch (error) {
    return error instanceof Error
      ? `Indeks FTS5 gotowy; nie udało się wygenerować embeddingów: ${error.message}`
      : 'Indeks FTS5 gotowy; błąd generowania embeddingów.';
  }
}

async function handleWatchedUpsert(
  vaultPath: string,
  kind: 'add' | 'change',
  relativePath: string,
): Promise<void> {
  await scanVault(vaultPath);
  const database = await ensureIndexDatabase();
  const note = await readVaultNote(relativePath);
  const fullPath = join(vaultPath, ...relativePath.split('/'));
  const fileStats = await stat(fullPath);

  const insertedChunkIds = upsertNoteInDb(
    database,
    vaultPath,
    note,
    Math.trunc(fileStats.mtimeMs),
  );
  const config = await readAppConfig();
  const embeddingModel = config.llm.embeddingModel.trim() || null;
  const embWarning = await generateMissingEmbeddings(database, insertedChunkIds);

  updateAndBroadcastStatus(database, {
    state: 'ready',
    vaultPath,
    embeddingModel,
    lastIndexedAt: new Date().toISOString(),
    error: embWarning,
  });

  const event: VaultChangedEvent = {
    kind,
    relativePath,
    timestamp: new Date().toISOString(),
  };
  broadcastToWindows(IPC_CHANNELS.VAULT_CHANGED, event);
}

async function handleWatchedUnlink(
  vaultPath: string,
  relativePath: string,
): Promise<void> {
  await scanVault(vaultPath);
  const database = await ensureIndexDatabase();
  deleteNoteFromDb(database, relativePath);

  updateAndBroadcastStatus(database, {
    state: 'ready',
    lastIndexedAt: new Date().toISOString(),
  });

  const event: VaultChangedEvent = {
    kind: 'unlink',
    relativePath,
    timestamp: new Date().toISOString(),
  };
  broadcastToWindows(IPC_CHANNELS.VAULT_CHANGED, event);
}

export async function syncVaultIndex(options?: {
  force?: boolean;
}): Promise<IndexStatus> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const run = async (): Promise<IndexStatus> => {
    const database = await ensureIndexDatabase();
    const config = await readAppConfig();
    const vaultPath = config.vaultPath;
    const embeddingModel = config.llm.embeddingModel.trim() || null;

    if (!vaultPath) {
      await stopVaultWatcher();
      currentStatus = {
        state: 'idle',
        vaultPath: null,
        totalNotes: 0,
        totalChunks: 0,
        embeddedChunks: 0,
        embeddingModel,
        watcherActive: false,
        progressCurrent: 0,
        progressTotal: 0,
        lastIndexedAt: null,
        error: null,
      };
      broadcastToWindows(IPC_CHANNELS.INDEX_STATUS, currentStatus);
      return currentStatus;
    }

    try {
      const scanned = await scanVault(vaultPath);
      if (!scanned) {
        return currentStatus;
      }

      const vaultChanged = getMetaValue(database, 'vault_path') !== vaultPath;
      if (vaultChanged || options?.force) {
        clearIndexTables(database, vaultPath);
      }

      const existingMap = new Map(
        listIndexedNotes(database).map((row) => [row.relative_path, row]),
      );
      const diskPathSet = new Set(
        scanned.files.map((file) => file.relativePath),
      );

      let removedCount = 0;
      for (const oldPath of existingMap.keys()) {
        if (!diskPathSet.has(oldPath)) {
          deleteNoteFromDb(database, oldPath);
          removedCount++;
        }
      }

      const filesToIndex = scanned.files.filter((file) => {
        if (options?.force || vaultChanged) {
          return true;
        }
        const existing = existingMap.get(file.relativePath);
        if (!existing) {
          return true;
        }
        const fileMtimeMs = Math.trunc(new Date(file.modifiedAt).getTime());
        return (
          existing.mtime_ms !== fileMtimeMs ||
          existing.size_bytes !== file.sizeBytes
        );
      });

      if (filesToIndex.length > 0 || options?.force || vaultChanged) {
        updateAndBroadcastStatus(database, {
          state: 'indexing',
          vaultPath,
          embeddingModel,
          progressCurrent: 0,
          progressTotal: filesToIndex.length,
          error: null,
        });

        for (let i = 0; i < filesToIndex.length; i++) {
          const file = filesToIndex[i];
          try {
            const note = await readVaultNote(file.relativePath);
            upsertNoteInDb(
              database,
              vaultPath,
              note,
              Math.trunc(new Date(note.modifiedAt).getTime()),
            );
          } catch {
            // Skip individual unreadable files cleanly
          }

          if ((i + 1) % 5 === 0 || i + 1 === filesToIndex.length) {
            updateAndBroadcastStatus(database, {
              state: 'indexing',
              vaultPath,
              embeddingModel,
              progressCurrent: i + 1,
              progressTotal: filesToIndex.length,
            });
          }
        }
      }

      const embWarning = await generateMissingEmbeddings(database);
      await startVaultWatcher(vaultPath, {
        onUpsert: (kind, relPath) =>
          handleWatchedUpsert(vaultPath, kind, relPath),
        onUnlink: (relPath) => handleWatchedUnlink(vaultPath, relPath),
      });

      const didModify =
        filesToIndex.length > 0 ||
        removedCount > 0 ||
        vaultChanged ||
        Boolean(options?.force);

      return updateAndBroadcastStatus(database, {
        state: 'ready',
        vaultPath,
        embeddingModel,
        progressCurrent: filesToIndex.length,
        progressTotal: filesToIndex.length,
        lastIndexedAt: didModify
          ? new Date().toISOString()
          : (currentStatus.lastIndexedAt ?? new Date().toISOString()),
        error: embWarning,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Nie udało się zaktualizować lokalnego indeksu SQLite.';
      return updateAndBroadcastStatus(database, {
        state: 'error',
        vaultPath,
        embeddingModel,
        error: errorMessage,
      });
    }
  };

  activeSyncPromise = run().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}

export async function getIndexStatus(): Promise<IndexStatus> {
  const database = await ensureIndexDatabase();
  const config = await readAppConfig();
  return updateAndBroadcastStatus(database, {
    vaultPath: config.vaultPath,
    embeddingModel: config.llm.embeddingModel.trim() || null,
  });
}

export async function hybridSearchChunks(
  rawQuery: string,
  options?: { topK?: number },
): Promise<RagChunkMatch[]> {
  const query = rawQuery.trim();
  if (query.length === 0) {
    return [];
  }

  const database = await ensureIndexDatabase();
  const config = await readAppConfig();
  if (!config.vaultPath) {
    return [];
  }

  const storedVault = getMetaValue(database, 'vault_path');
  const counts = getIndexCounts(database, null);
  if (storedVault !== config.vaultPath || counts.totalNotes === 0) {
    await syncVaultIndex();
  }

  const topK = Math.min(10, Math.max(1, Math.floor(options?.topK ?? 5)));
  return executeHybridSearch(database, config.llm, query, topK);
}

export async function shutdownIndexService(): Promise<void> {
  await stopVaultWatcher();
  closeIndexDatabase();
}
