export type LlmProvider = 'ollama' | 'openai-compatible';

export interface LlmConfig {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  embeddingModel: string;
}

export interface LlmModelInfo {
  name: string;
  sizeBytes?: number;
  details?: string;
}

export interface LlmTestConnectionRequest {
  provider: LlmProvider;
  baseUrl: string;
}

export interface LlmTestConnectionResponse {
  ok: boolean;
  provider: LlmProvider;
  baseUrl: string;
  models: LlmModelInfo[];
  latencyMs: number;
  error: string | null;
}

export type ChatContextMode = 'rag' | 'active-note' | 'vault-search';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export type ContextSourceMatchType = 'direct' | 'fts5' | 'vector' | 'hybrid';

export interface ChatContextSource {
  relativePath: string;
  title: string;
  heading?: string | null;
  matchType?: ContextSourceMatchType;
  truncated: boolean;
}

export interface LlmChatStartRequest {
  requestId: string;
  question: string;
  history: ChatHistoryMessage[];
  contextMode: ChatContextMode;
  activeNotePath: string | null;
  searchQuery?: string;
}

export interface LlmChatStartResponse {
  requestId: string;
  sources: ChatContextSource[];
}

export interface LlmChatAbortRequest {
  requestId: string;
}

export type LlmChatStreamEvent =
  | {
      type: 'delta';
      requestId: string;
      content: string;
    }
  | {
      type: 'done';
      requestId: string;
      aborted: boolean;
    }
  | {
      type: 'error';
      requestId: string;
      error: string;
    };
