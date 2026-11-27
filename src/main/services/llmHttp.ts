import type { LlmConfig, LlmProvider } from '../../shared/ipc';

const EMBEDDING_TIMEOUT_MS = 20_000;
const COMPLETION_TIMEOUT_MS = 120_000;

export interface LlmChatMessagePayload {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function isPrivateOrLoopbackHost(rawHostname: string): boolean {
  const host = rawHostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4Match) {
    return false;
  }
  const a = Number(ipv4Match[1]);
  const b = Number(ipv4Match[2]);
  if (a === 127 || a === 10) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  return false;
}

export function validateAndNormalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0) {
    throw new Error('Podaj adres lokalnego serwera LLM w ustawieniach.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Nieprawidłowy adres URL serwera LLM (oczekiwano np. http://localhost:11434).',
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Obsługiwane są wyłącznie protokoły http:// oraz https://.');
  }

  if (!isPrivateOrLoopbackHost(parsed.hostname)) {
    throw new Error(
      `Ze względów prywatności aplikacja łączy się wyłącznie z lokalnymi serwerami (localhost / sieć LAN). Odrzucono host: ${parsed.hostname}.`,
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function buildModelsUrl(provider: LlmProvider, baseUrl: string): string {
  if (provider === 'ollama') {
    return `${baseUrl}/api/tags`;
  }
  return baseUrl.endsWith('/v1') ? `${baseUrl}/models` : `${baseUrl}/v1/models`;
}

export function buildChatUrl(provider: LlmProvider, baseUrl: string): string {
  if (provider === 'ollama') {
    return `${baseUrl}/api/chat`;
  }
  return baseUrl.endsWith('/v1')
    ? `${baseUrl}/chat/completions`
    : `${baseUrl}/v1/chat/completions`;
}

function buildEmbeddingsUrl(provider: LlmProvider, baseUrl: string): string {
  if (provider === 'ollama') {
    return `${baseUrl}/api/embed`;
  }
  return baseUrl.endsWith('/v1')
    ? `${baseUrl}/embeddings`
    : `${baseUrl}/v1/embeddings`;
}

export function formatFetchError(error: unknown, baseUrl: string): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return `Przekroczono czas oczekiwania na odpowiedź serwera (${baseUrl}).`;
    }
    const cause = error.cause as { code?: string } | undefined;
    if (cause?.code === 'ECONNREFUSED') {
      return `Odmowa połączenia z ${baseUrl}. Upewnij się, że lokalny serwer LLM (np. Ollama lub LM Studio) jest uruchomiony.`;
    }
    return error.message;
  }
  return `Nie udało się połączyć z lokalnym serwerem LLM (${baseUrl}).`;
}

export function buildChatRequestBody(
  provider: LlmProvider,
  model: string,
  messages: LlmChatMessagePayload[],
  stream: boolean,
): Record<string, unknown> {
  if (provider === 'ollama') {
    return {
      model,
      messages,
      stream,
      options: { temperature: 0.2 },
    };
  }
  return {
    model,
    messages,
    stream,
    temperature: 0.2,
  };
}

/**
 * Executes a non-streaming local LLM chat completion (used by Life Assistant tools).
 */
export async function requestLocalChatCompletion(
  config: LlmConfig,
  messages: LlmChatMessagePayload[],
): Promise<string> {
  const baseUrl = validateAndNormalizeBaseUrl(config.baseUrl);
  const model = config.model.trim();
  if (!model) {
    throw new Error(
      'Nie wybrano lokalnego modelu LLM. Skonfiguruj model w Ustawieniach LLM.',
    );
  }

  const chatUrl = buildChatUrl(config.provider, baseUrl);
  const requestBody = buildChatRequestBody(
    config.provider,
    model,
    messages,
    false,
  );

  try {
    const response = await fetch(chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(COMPLETION_TIMEOUT_MS),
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

    const data = (await response.json()) as {
      message?: { content?: string };
      choices?: Array<{ message?: { content?: string } }>;
      error?: string | { message?: string };
    };

    if (data.error) {
      const errMsg =
        typeof data.error === 'string'
          ? data.error
          : (data.error.message ?? 'Nieznany błąd modelu');
      throw new Error(errMsg);
    }

    const content =
      config.provider === 'ollama'
        ? data.message?.content
        : data.choices?.[0]?.message?.content;

    if (typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Lokalny model zwrócił pustą odpowiedź.');
    }

    return content.trim();
  } catch (error) {
    throw new Error(formatFetchError(error, baseUrl));
  }
}

function isValidNumberVector(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0])
  );
}

/**
 * Generates embeddings locally using the user-configured Ollama or OpenAI-compatible server.
 * Returns null if no embedding model or base URL is configured.
 */
export async function requestLocalEmbeddings(
  config: LlmConfig,
  inputs: string[],
): Promise<Float32Array[] | null> {
  const embeddingModel = config.embeddingModel.trim();
  if (!embeddingModel || !config.baseUrl.trim() || inputs.length === 0) {
    return null;
  }

  const baseUrl = validateAndNormalizeBaseUrl(config.baseUrl);
  const url = buildEmbeddingsUrl(config.provider, baseUrl);

  if (config.provider === 'ollama') {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ model: embeddingModel, input: inputs }),
      signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
    });

    if (response.status === 404) {
      const legacyVectors: Float32Array[] = [];
      for (const prompt of inputs) {
        const legacyRes = await fetch(`${baseUrl}/api/embeddings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ model: embeddingModel, prompt }),
          signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
        });
        if (!legacyRes.ok) {
          throw new Error(
            `Błąd modelu embeddingowego HTTP ${legacyRes.status}.`,
          );
        }
        const legacyData = (await legacyRes.json()) as { embedding?: unknown };
        if (!isValidNumberVector(legacyData.embedding)) {
          throw new Error(
            'Serwer Ollama zwrócił nieprawidłowy wektor embeddingu.',
          );
        }
        legacyVectors.push(new Float32Array(legacyData.embedding));
      }
      return legacyVectors;
    }

    if (!response.ok) {
      throw new Error(
        `Serwer Ollama zwrócił błąd HTTP ${response.status} dla embeddingów modelu „${embeddingModel}”.`,
      );
    }

    const payload = (await response.json()) as {
      embeddings?: unknown;
      embedding?: unknown;
    };

    if (
      Array.isArray(payload.embeddings) &&
      payload.embeddings.length === inputs.length &&
      payload.embeddings.every((v) => isValidNumberVector(v))
    ) {
      return payload.embeddings.map((v) => new Float32Array(v));
    }
    if (inputs.length === 1 && isValidNumberVector(payload.embedding)) {
      return [new Float32Array(payload.embedding)];
    }

    throw new Error('Nieprawidłowa odpowiedź embeddingów z serwera Ollama.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ model: embeddingModel, input: inputs }),
    signal: AbortSignal.timeout(EMBEDDING_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(
      `Serwer API zwrócił błąd HTTP ${response.status} dla embeddingów modelu „${embeddingModel}”.`,
    );
  }

  const payload = (await response.json()) as {
    data?: Array<{ index?: number; embedding?: unknown }>;
  };

  if (!Array.isArray(payload.data) || payload.data.length !== inputs.length) {
    throw new Error('Nieprawidłowa odpowiedź embeddingów z lokalnego API.');
  }

  const sorted = [...payload.data].sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  );
  const vectors: Float32Array[] = [];
  for (const item of sorted) {
    if (!isValidNumberVector(item.embedding)) {
      throw new Error('Lokalny serwer zwrócił nieprawidłowy wektor embeddingu.');
    }
    vectors.push(new Float32Array(item.embedding));
  }
  return vectors;
}
