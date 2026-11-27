/**
 * Shared IPC contract between Electron Main, Preload, and Renderer processes.
 * Domain types live in `src/shared/types/*` and are re-exported here alongside
 * channel names, `IpcInvokeMap`, and `ElectronApi`.
 */

export * from './types/app';
export * from './types/assistant';
export * from './types/llm';
export * from './types/rag';
export * from './types/vault';

import type { PingRequest, PingResponse } from './types/app';
import type {
  CreateInboxNoteRequest,
  CreateInboxNoteResponse,
  DesktopConfig,
  DesktopQuickActionEvent,
  DesktopStatus,
  SummarizeRecentDaysRequest,
  SummarizeRecentDaysResponse,
} from './types/assistant';
import type {
  LlmChatAbortRequest,
  LlmChatStartRequest,
  LlmChatStartResponse,
  LlmChatStreamEvent,
  LlmConfig,
  LlmTestConnectionRequest,
  LlmTestConnectionResponse,
} from './types/llm';
import type {
  IndexRebuildRequest,
  IndexSearchRequest,
  IndexStatus,
  RagChunkMatch,
} from './types/rag';
import type {
  VaultChangedEvent,
  VaultConfigResponse,
  VaultNote,
  VaultReadNoteRequest,
  VaultScanResult,
  VaultSearchRequest,
  VaultSearchResult,
  VaultSelectFolderResponse,
} from './types/vault';

export const IPC_CHANNELS = {
  APP_PING: 'app:ping',
  VAULT_GET_CONFIG: 'vault:getConfig',
  VAULT_SELECT_FOLDER: 'vault:selectFolder',
  VAULT_SCAN: 'vault:scan',
  VAULT_READ_NOTE: 'vault:readNote',
  VAULT_SEARCH: 'vault:search',
  VAULT_CHANGED: 'vault:changed',
  LLM_GET_CONFIG: 'llm:getConfig',
  LLM_SAVE_CONFIG: 'llm:saveConfig',
  LLM_TEST_CONNECTION: 'llm:testConnection',
  LLM_CHAT_START: 'llm:chatStart',
  LLM_CHAT_ABORT: 'llm:chatAbort',
  LLM_CHAT_STREAM: 'llm:chatStream',
  INDEX_GET_STATUS: 'index:getStatus',
  INDEX_REBUILD: 'index:rebuild',
  INDEX_SEARCH: 'index:search',
  INDEX_STATUS: 'index:status',
  ASSISTANT_CREATE_INBOX_NOTE: 'assistant:createInboxNote',
  ASSISTANT_SUMMARIZE_RECENT_DAYS: 'assistant:summarizeRecentDays',
  DESKTOP_GET_STATUS: 'desktop:getStatus',
  DESKTOP_SAVE_CONFIG: 'desktop:saveConfig',
  DESKTOP_QUICK_ACTION: 'desktop:quickAction',
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

/**
 * Request-response (`ipcRenderer.invoke` <-> `ipcMain.handle`) channel map.
 */
export interface IpcInvokeMap {
  [IPC_CHANNELS.APP_PING]: {
    args: [payload?: PingRequest];
    result: PingResponse;
  };
  [IPC_CHANNELS.VAULT_GET_CONFIG]: {
    args: [];
    result: VaultConfigResponse;
  };
  [IPC_CHANNELS.VAULT_SELECT_FOLDER]: {
    args: [];
    result: VaultSelectFolderResponse;
  };
  [IPC_CHANNELS.VAULT_SCAN]: {
    args: [];
    result: VaultScanResult | null;
  };
  [IPC_CHANNELS.VAULT_READ_NOTE]: {
    args: [payload: VaultReadNoteRequest];
    result: VaultNote;
  };
  [IPC_CHANNELS.VAULT_SEARCH]: {
    args: [payload: VaultSearchRequest];
    result: VaultSearchResult[];
  };
  [IPC_CHANNELS.LLM_GET_CONFIG]: {
    args: [];
    result: LlmConfig;
  };
  [IPC_CHANNELS.LLM_SAVE_CONFIG]: {
    args: [payload: LlmConfig];
    result: LlmConfig;
  };
  [IPC_CHANNELS.LLM_TEST_CONNECTION]: {
    args: [payload: LlmTestConnectionRequest];
    result: LlmTestConnectionResponse;
  };
  [IPC_CHANNELS.LLM_CHAT_START]: {
    args: [payload: LlmChatStartRequest];
    result: LlmChatStartResponse;
  };
  [IPC_CHANNELS.LLM_CHAT_ABORT]: {
    args: [payload: LlmChatAbortRequest];
    result: { aborted: boolean };
  };
  [IPC_CHANNELS.INDEX_GET_STATUS]: {
    args: [];
    result: IndexStatus;
  };
  [IPC_CHANNELS.INDEX_REBUILD]: {
    args: [payload?: IndexRebuildRequest];
    result: IndexStatus;
  };
  [IPC_CHANNELS.INDEX_SEARCH]: {
    args: [payload: IndexSearchRequest];
    result: RagChunkMatch[];
  };
  [IPC_CHANNELS.ASSISTANT_CREATE_INBOX_NOTE]: {
    args: [payload: CreateInboxNoteRequest];
    result: CreateInboxNoteResponse;
  };
  [IPC_CHANNELS.ASSISTANT_SUMMARIZE_RECENT_DAYS]: {
    args: [payload: SummarizeRecentDaysRequest];
    result: SummarizeRecentDaysResponse;
  };
  [IPC_CHANNELS.DESKTOP_GET_STATUS]: {
    args: [];
    result: DesktopStatus;
  };
  [IPC_CHANNELS.DESKTOP_SAVE_CONFIG]: {
    args: [payload: DesktopConfig];
    result: DesktopStatus;
  };
}

/**
 * Strongly typed API exposed to the Renderer process on `window.api`.
 */
export interface ElectronApi {
  app: {
    ping: (payload?: PingRequest) => Promise<PingResponse>;
  };
  vault: {
    getConfig: () => Promise<VaultConfigResponse>;
    selectFolder: () => Promise<VaultSelectFolderResponse>;
    scan: () => Promise<VaultScanResult | null>;
    readNote: (payload: VaultReadNoteRequest) => Promise<VaultNote>;
    search: (payload: VaultSearchRequest) => Promise<VaultSearchResult[]>;
    onChanged: (listener: (event: VaultChangedEvent) => void) => () => void;
  };
  llm: {
    getConfig: () => Promise<LlmConfig>;
    saveConfig: (payload: LlmConfig) => Promise<LlmConfig>;
    testConnection: (
      payload: LlmTestConnectionRequest,
    ) => Promise<LlmTestConnectionResponse>;
    chatStart: (payload: LlmChatStartRequest) => Promise<LlmChatStartResponse>;
    chatAbort: (payload: LlmChatAbortRequest) => Promise<{ aborted: boolean }>;
    onChatStream: (
      listener: (event: LlmChatStreamEvent) => void,
    ) => () => void;
  };
  index: {
    getStatus: () => Promise<IndexStatus>;
    rebuild: (payload?: IndexRebuildRequest) => Promise<IndexStatus>;
    search: (payload: IndexSearchRequest) => Promise<RagChunkMatch[]>;
    onStatus: (listener: (status: IndexStatus) => void) => () => void;
  };
  assistant: {
    createInboxNote: (
      payload: CreateInboxNoteRequest,
    ) => Promise<CreateInboxNoteResponse>;
    summarizeRecentDays: (
      payload: SummarizeRecentDaysRequest,
    ) => Promise<SummarizeRecentDaysResponse>;
  };
  desktop: {
    getStatus: () => Promise<DesktopStatus>;
    saveConfig: (payload: DesktopConfig) => Promise<DesktopStatus>;
    onQuickAction: (
      listener: (event: DesktopQuickActionEvent) => void,
    ) => () => void;
  };
}
