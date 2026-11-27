import {
  contextBridge,
  ipcRenderer,
  type IpcRendererEvent,
} from 'electron';
import {
  IPC_CHANNELS,
  type DesktopQuickActionEvent,
  type ElectronApi,
  type IndexStatus,
  type IpcInvokeMap,
  type LlmChatStreamEvent,
  type VaultChangedEvent,
} from '../shared/ipc';

function invokeIpc<C extends keyof IpcInvokeMap>(
  channel: C,
  ...args: IpcInvokeMap[C]['args']
): Promise<IpcInvokeMap[C]['result']> {
  return ipcRenderer.invoke(channel, ...args);
}

const api: ElectronApi = {
  app: {
    ping: (payload) => invokeIpc(IPC_CHANNELS.APP_PING, payload),
  },
  vault: {
    getConfig: () => invokeIpc(IPC_CHANNELS.VAULT_GET_CONFIG),
    selectFolder: () => invokeIpc(IPC_CHANNELS.VAULT_SELECT_FOLDER),
    scan: () => invokeIpc(IPC_CHANNELS.VAULT_SCAN),
    readNote: (payload) => invokeIpc(IPC_CHANNELS.VAULT_READ_NOTE, payload),
    search: (payload) => invokeIpc(IPC_CHANNELS.VAULT_SEARCH, payload),
    onChanged: (listener) => {
      const handler = (
        _event: IpcRendererEvent,
        data: VaultChangedEvent,
      ) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.VAULT_CHANGED, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.VAULT_CHANGED, handler);
      };
    },
  },
  llm: {
    getConfig: () => invokeIpc(IPC_CHANNELS.LLM_GET_CONFIG),
    saveConfig: (payload) => invokeIpc(IPC_CHANNELS.LLM_SAVE_CONFIG, payload),
    testConnection: (payload) =>
      invokeIpc(IPC_CHANNELS.LLM_TEST_CONNECTION, payload),
    chatStart: (payload) => invokeIpc(IPC_CHANNELS.LLM_CHAT_START, payload),
    chatAbort: (payload) => invokeIpc(IPC_CHANNELS.LLM_CHAT_ABORT, payload),
    onChatStream: (listener) => {
      const handler = (
        _event: IpcRendererEvent,
        data: LlmChatStreamEvent,
      ) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.LLM_CHAT_STREAM, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.LLM_CHAT_STREAM, handler);
      };
    },
  },
  index: {
    getStatus: () => invokeIpc(IPC_CHANNELS.INDEX_GET_STATUS),
    rebuild: (payload) => invokeIpc(IPC_CHANNELS.INDEX_REBUILD, payload),
    search: (payload) => invokeIpc(IPC_CHANNELS.INDEX_SEARCH, payload),
    onStatus: (listener) => {
      const handler = (_event: IpcRendererEvent, data: IndexStatus) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.INDEX_STATUS, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.INDEX_STATUS, handler);
      };
    },
  },
  assistant: {
    createInboxNote: (payload) =>
      invokeIpc(IPC_CHANNELS.ASSISTANT_CREATE_INBOX_NOTE, payload),
    summarizeRecentDays: (payload) =>
      invokeIpc(IPC_CHANNELS.ASSISTANT_SUMMARIZE_RECENT_DAYS, payload),
  },
  desktop: {
    getStatus: () => invokeIpc(IPC_CHANNELS.DESKTOP_GET_STATUS),
    saveConfig: (payload) =>
      invokeIpc(IPC_CHANNELS.DESKTOP_SAVE_CONFIG, payload),
    onQuickAction: (listener) => {
      const handler = (
        _event: IpcRendererEvent,
        data: DesktopQuickActionEvent,
      ) => {
        listener(data);
      };
      ipcRenderer.on(IPC_CHANNELS.DESKTOP_QUICK_ACTION, handler);
      return () => {
        ipcRenderer.removeListener(IPC_CHANNELS.DESKTOP_QUICK_ACTION, handler);
      };
    },
  },
};

contextBridge.exposeInMainWorld('api', api);
