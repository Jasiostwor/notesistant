import {
  BrowserWindow,
  ipcMain,
  type IpcMainInvokeEvent,
} from 'electron';
import {
  IPC_CHANNELS,
  type ChatContextMode,
  type IpcInvokeMap,
  type PingRequest,
  type PingResponse,
} from '../../shared/ipc';
import {
  createInboxNoteFromTemplate,
  summarizeRecentDays,
} from '../services/assistantToolsService';
import {
  getDesktopStatus,
  saveDesktopConfig,
} from '../services/desktopService';
import { parseInboxTemplate } from '../services/inboxTemplates';
import {
  getIndexStatus,
  hybridSearchChunks,
  syncVaultIndex,
} from '../services/indexService';
import {
  abortLlmChat,
  getLlmConfig,
  saveLlmConfig,
  startLlmChat,
  testLlmConnection,
} from '../services/llmService';
import {
  getVaultConfig,
  readVaultNote,
  scanVault,
  searchVaultNotes,
  selectVaultFolder,
} from '../services/vaultService';

const MAX_PING_MESSAGE_LENGTH = 200;
const MAX_SEARCH_QUERY_LENGTH = 200;

function handleIpc<C extends keyof IpcInvokeMap>(
  channel: C,
  handler: (
    event: IpcMainInvokeEvent,
    ...args: IpcInvokeMap[C]['args']
  ) => Promise<IpcInvokeMap[C]['result']> | IpcInvokeMap[C]['result'],
): void {
  ipcMain.removeHandler(channel);
  ipcMain.handle(channel, (event, ...args) =>
    handler(event, ...(args as IpcInvokeMap[C]['args'])),
  );
}

function sanitizePingMessage(payload?: PingRequest): string {
  if (!payload || typeof payload.message !== 'string') {
    return 'ping';
  }
  const trimmed = payload.message.trim();
  return trimmed.length > 0
    ? trimmed.slice(0, MAX_PING_MESSAGE_LENGTH)
    : 'ping';
}

function parseContextMode(value: unknown): ChatContextMode {
  return value === 'active-note' || value === 'vault-search' || value === 'rag'
    ? value
    : 'rag';
}

function registerAppIpc(): void {
  handleIpc(IPC_CHANNELS.APP_PING, (_event, payload): PingResponse => ({
    pong: true,
    echo: sanitizePingMessage(payload),
    timestamp: new Date().toISOString(),
    runtime: {
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
      platform: process.platform,
    },
  }));
}

function registerVaultIpc(): void {
  handleIpc(IPC_CHANNELS.VAULT_GET_CONFIG, () => getVaultConfig());

  handleIpc(IPC_CHANNELS.VAULT_SELECT_FOLDER, async (event) => {
    const parentWindow = BrowserWindow.fromWebContents(event.sender);
    const result = await selectVaultFolder(parentWindow);
    if (!result.canceled && result.vault) {
      void syncVaultIndex();
    }
    return result;
  });

  handleIpc(IPC_CHANNELS.VAULT_SCAN, async () => {
    const result = await scanVault();
    if (result) {
      void syncVaultIndex();
    }
    return result;
  });

  handleIpc(IPC_CHANNELS.VAULT_READ_NOTE, (_event, payload) => {
    if (!payload || typeof payload.relativePath !== 'string') {
      throw new Error('Brak poprawnego parametru relativePath.');
    }
    return readVaultNote(payload.relativePath);
  });

  handleIpc(IPC_CHANNELS.VAULT_SEARCH, (_event, payload) => {
    if (!payload || typeof payload.query !== 'string') {
      return [];
    }
    const query = payload.query.slice(0, MAX_SEARCH_QUERY_LENGTH);
    const limit =
      typeof payload.limit === 'number' && Number.isFinite(payload.limit)
        ? payload.limit
        : undefined;
    return searchVaultNotes(query, limit);
  });
}

function registerLlmIpc(): void {
  handleIpc(IPC_CHANNELS.LLM_GET_CONFIG, () => getLlmConfig());

  handleIpc(IPC_CHANNELS.LLM_SAVE_CONFIG, (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Nieprawidłowa konfiguracja LLM.');
    }
    return saveLlmConfig({
      provider:
        payload.provider === 'openai-compatible'
          ? 'openai-compatible'
          : 'ollama',
      baseUrl: typeof payload.baseUrl === 'string' ? payload.baseUrl : '',
      model: typeof payload.model === 'string' ? payload.model : '',
      embeddingModel:
        typeof payload.embeddingModel === 'string'
          ? payload.embeddingModel
          : '',
    });
  });

  handleIpc(IPC_CHANNELS.LLM_TEST_CONNECTION, (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Brak parametrów testu połączenia.');
    }
    return testLlmConnection({
      provider:
        payload.provider === 'openai-compatible'
          ? 'openai-compatible'
          : 'ollama',
      baseUrl: typeof payload.baseUrl === 'string' ? payload.baseUrl : '',
    });
  });

  handleIpc(IPC_CHANNELS.LLM_CHAT_START, (event, payload) => {
    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof payload.requestId !== 'string' ||
      payload.requestId.trim().length === 0 ||
      typeof payload.question !== 'string'
    ) {
      throw new Error('Nieprawidłowe żądanie czatu.');
    }
    return startLlmChat(
      {
        requestId: payload.requestId.trim(),
        question: payload.question,
        history: Array.isArray(payload.history) ? payload.history : [],
        contextMode: parseContextMode(payload.contextMode),
        activeNotePath:
          typeof payload.activeNotePath === 'string'
            ? payload.activeNotePath
            : null,
        searchQuery:
          typeof payload.searchQuery === 'string'
            ? payload.searchQuery
            : undefined,
      },
      event.sender,
    );
  });

  handleIpc(IPC_CHANNELS.LLM_CHAT_ABORT, (_event, payload) => {
    if (!payload || typeof payload.requestId !== 'string') {
      return { aborted: false };
    }
    return abortLlmChat(payload.requestId);
  });
}

function registerIndexIpc(): void {
  handleIpc(IPC_CHANNELS.INDEX_GET_STATUS, () => getIndexStatus());
  handleIpc(IPC_CHANNELS.INDEX_REBUILD, (_event, payload) =>
    syncVaultIndex({ force: Boolean(payload?.force) }),
  );
  handleIpc(IPC_CHANNELS.INDEX_SEARCH, (_event, payload) => {
    if (!payload || typeof payload.query !== 'string') {
      return [];
    }
    const query = payload.query.slice(0, MAX_SEARCH_QUERY_LENGTH);
    const topK =
      typeof payload.topK === 'number' && Number.isFinite(payload.topK)
        ? payload.topK
        : undefined;
    return hybridSearchChunks(query, { topK });
  });
}

function registerAssistantIpc(): void {
  handleIpc(IPC_CHANNELS.ASSISTANT_CREATE_INBOX_NOTE, (_event, payload) => {
    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof payload.title !== 'string'
    ) {
      throw new Error('Brak wymaganego tytułu nowej notatki.');
    }
    return createInboxNoteFromTemplate({
      template: parseInboxTemplate(payload.template),
      title: payload.title,
      body: typeof payload.body === 'string' ? payload.body : '',
      tags: Array.isArray(payload.tags)
        ? payload.tags.filter((t): t is string => typeof t === 'string')
        : undefined,
      sourcePaths: Array.isArray(payload.sourcePaths)
        ? payload.sourcePaths.filter((p): p is string => typeof p === 'string')
        : undefined,
      periodDays:
        typeof payload.periodDays === 'number' &&
        Number.isFinite(payload.periodDays)
          ? payload.periodDays
          : undefined,
    });
  });

  handleIpc(IPC_CHANNELS.ASSISTANT_SUMMARIZE_RECENT_DAYS, (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Brak parametrów podsumowania ostatnich dni.');
    }
    const days =
      typeof payload.days === 'number' && Number.isFinite(payload.days)
        ? payload.days
        : 7;
    return summarizeRecentDays({
      days,
      saveToInbox: Boolean(payload.saveToInbox),
    });
  });
}

function registerDesktopIpc(): void {
  handleIpc(IPC_CHANNELS.DESKTOP_GET_STATUS, () => getDesktopStatus());
  handleIpc(IPC_CHANNELS.DESKTOP_SAVE_CONFIG, (_event, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Nieprawidłowa konfiguracja desktopowa.');
    }
    return saveDesktopConfig({
      globalShortcut:
        typeof payload.globalShortcut === 'string'
          ? payload.globalShortcut
          : '',
      minimizeToTray: Boolean(payload.minimizeToTray),
    });
  });
}

export function registerIpcHandlers(): void {
  registerAppIpc();
  registerVaultIpc();
  registerLlmIpc();
  registerIndexIpc();
  registerAssistantIpc();
  registerDesktopIpc();
}
