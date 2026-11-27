import type { WebContents } from 'electron';
import {
  IPC_CHANNELS,
  type LlmChatStartRequest,
  type LlmChatStartResponse,
  type LlmChatStreamEvent,
  type LlmConfig,
  type LlmProvider,
  type LlmTestConnectionRequest,
  type LlmTestConnectionResponse,
} from '../../shared/ipc';
import { readAppConfig, updateAppConfig } from './configService';
import { syncVaultIndex } from './indexService';
import {
  buildChatRequestBody,
  buildChatUrl,
  buildModelsUrl,
  formatFetchError,
  validateAndNormalizeBaseUrl,
  type LlmChatMessagePayload,
} from './llmHttp';
import {
  buildSystemPrompt,
  resolveChatContext,
  sanitizeChatHistory,
} from './llm/chatContext';
import {
  consumeOllamaStream,
  consumeOpenAiStream,
  parseOllamaModels,
  parseOpenAiModels,
} from './llm/streamParsers';

const CONNECTION_TIMEOUT_MS = 8_000;
const MAX_QUESTION_LENGTH = 4_000;

const activeStreams = new Map<string, AbortController>();

function emitStreamEvent(
  webContents: WebContents,
  event: LlmChatStreamEvent,
): void {
  if (!webContents.isDestroyed()) {
    webContents.send(IPC_CHANNELS.LLM_CHAT_STREAM, event);
  }
}

export async function getLlmConfig(): Promise<LlmConfig> {
  const config = await readAppConfig();
  return config.llm;
}

export async function saveLlmConfig(input: LlmConfig): Promise<LlmConfig> {
  const previous = (await readAppConfig()).llm;
  const provider: LlmProvider =
    input.provider === 'openai-compatible' ? 'openai-compatible' : 'ollama';
  const baseUrl =
    input.baseUrl.trim().length > 0
      ? validateAndNormalizeBaseUrl(input.baseUrl)
      : '';
  const model = input.model.trim();
  const embeddingModel = input.embeddingModel.trim();

  const updated = await updateAppConfig({
    llm: { provider, baseUrl, model, embeddingModel },
  });

  if (
    updated.vaultPath &&
    embeddingModel.length > 0 &&
    (previous.embeddingModel !== embeddingModel || previous.baseUrl !== baseUrl)
  ) {
    void syncVaultIndex();
  }

  return updated.llm;
}

export async function testLlmConnection(
  request: LlmTestConnectionRequest,
): Promise<LlmTestConnectionResponse> {
  const provider: LlmProvider =
    request.provider === 'openai-compatible' ? 'openai-compatible' : 'ollama';
  const startedAt = Date.now();

  let baseUrl: string;
  try {
    baseUrl = validateAndNormalizeBaseUrl(request.baseUrl);
  } catch (error) {
    return {
      ok: false,
      provider,
      baseUrl: request.baseUrl.trim(),
      models: [],
      latencyMs: Date.now() - startedAt,
      error:
        error instanceof Error ? error.message : 'Nieprawidłowy adres URL.',
    };
  }

  const modelsUrl = buildModelsUrl(provider, baseUrl);
  try {
    const response = await fetch(modelsUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(CONNECTION_TIMEOUT_MS),
    });

    if (!response.ok) {
      return {
        ok: false,
        provider,
        baseUrl,
        models: [],
        latencyMs: Date.now() - startedAt,
        error: `Serwer odpowiedział statusem HTTP ${response.status} (${response.statusText || 'błąd'}) dla ${modelsUrl}.`,
      };
    }

    const payload: unknown = await response.json();
    const models =
      provider === 'ollama'
        ? parseOllamaModels(payload)
        : parseOpenAiModels(payload);

    return {
      ok: true,
      provider,
      baseUrl,
      models,
      latencyMs: Date.now() - startedAt,
      error: null,
    };
  } catch (error) {
    return {
      ok: false,
      provider,
      baseUrl,
      models: [],
      latencyMs: Date.now() - startedAt,
      error: formatFetchError(error, baseUrl),
    };
  }
}

async function runStreamingChat(
  requestId: string,
  config: LlmConfig,
  messages: LlmChatMessagePayload[],
  controller: AbortController,
  webContents: WebContents,
): Promise<void> {
  const chatUrl = buildChatUrl(config.provider, config.baseUrl);
  const requestBody = buildChatRequestBody(
    config.provider,
    config.model,
    messages,
    true,
  );

  try {
    const response = await fetch(chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept:
          config.provider === 'ollama'
            ? 'application/x-ndjson, application/json'
            : 'text/event-stream, application/json',
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = '';
      try {
        detail = (await response.text()).slice(0, 300).trim();
      } catch {
        detail = '';
      }
      throw new Error(
        `Serwer LLM zwrócił błąd HTTP ${response.status}${detail ? `: ${detail}` : ''}.`,
      );
    }

    const onDelta = (content: string) =>
      emitStreamEvent(webContents, { type: 'delta', requestId, content });

    if (config.provider === 'ollama') {
      await consumeOllamaStream(response, onDelta);
    } else {
      await consumeOpenAiStream(response, onDelta);
    }

    emitStreamEvent(webContents, { type: 'done', requestId, aborted: false });
  } catch (error) {
    if (controller.signal.aborted) {
      emitStreamEvent(webContents, { type: 'done', requestId, aborted: true });
    } else {
      emitStreamEvent(webContents, {
        type: 'error',
        requestId,
        error: formatFetchError(error, config.baseUrl),
      });
    }
  } finally {
    activeStreams.delete(requestId);
  }
}

export async function startLlmChat(
  request: LlmChatStartRequest,
  webContents: WebContents,
): Promise<LlmChatStartResponse> {
  const question = request.question.trim().slice(0, MAX_QUESTION_LENGTH);
  if (question.length === 0) {
    throw new Error('Wpisz pytanie do asystenta.');
  }

  const appConfig = await readAppConfig();
  const baseUrl = validateAndNormalizeBaseUrl(appConfig.llm.baseUrl);
  const model = appConfig.llm.model.trim();
  if (model.length === 0) {
    throw new Error(
      'Nie wybrano lokalnego modelu LLM. Otwórz Ustawienia, przetestuj połączenie i wybierz model.',
    );
  }

  const { contextBlock, sources } = await resolveChatContext({
    ...request,
    question,
  });

  const messages: LlmChatMessagePayload[] = [
    { role: 'system', content: buildSystemPrompt(contextBlock) },
    ...sanitizeChatHistory(request.history),
    { role: 'user', content: question },
  ];

  activeStreams.get(request.requestId)?.abort();
  const controller = new AbortController();
  activeStreams.set(request.requestId, controller);

  const onDestroyed = () => {
    controller.abort();
    activeStreams.delete(request.requestId);
  };
  webContents.once('destroyed', onDestroyed);

  const effectiveConfig: LlmConfig = {
    provider: appConfig.llm.provider,
    baseUrl,
    model,
    embeddingModel: appConfig.llm.embeddingModel,
  };

  queueMicrotask(() => {
    void runStreamingChat(
      request.requestId,
      effectiveConfig,
      messages,
      controller,
      webContents,
    ).finally(() => {
      if (!webContents.isDestroyed()) {
        webContents.removeListener('destroyed', onDestroyed);
      }
    });
  });

  return { requestId: request.requestId, sources };
}

export function abortLlmChat(requestId: string): { aborted: boolean } {
  const controller = activeStreams.get(requestId);
  if (!controller) {
    return { aborted: false };
  }
  controller.abort();
  activeStreams.delete(requestId);
  return { aborted: true };
}
