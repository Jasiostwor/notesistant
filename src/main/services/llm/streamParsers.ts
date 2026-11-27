import type { LlmModelInfo } from '../../../shared/ipc';

export function parseOllamaModels(data: unknown): LlmModelInfo[] {
  if (!data || typeof data !== 'object') {
    return [];
  }
  const models = (data as { models?: unknown }).models;
  if (!Array.isArray(models)) {
    return [];
  }

  const parsed: LlmModelInfo[] = [];
  for (const item of models) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    const name =
      typeof record['name'] === 'string'
        ? record['name'].trim()
        : typeof record['model'] === 'string'
          ? record['model'].trim()
          : '';
    if (!name) {
      continue;
    }

    const sizeBytes =
      typeof record['size'] === 'number' && Number.isFinite(record['size'])
        ? record['size']
        : undefined;

    let details: string | undefined;
    if (record['details'] && typeof record['details'] === 'object') {
      const detailRecord = record['details'] as Record<string, unknown>;
      const parts = [
        typeof detailRecord['parameter_size'] === 'string'
          ? detailRecord['parameter_size']
          : null,
        typeof detailRecord['quantization_level'] === 'string'
          ? detailRecord['quantization_level']
          : null,
      ].filter(Boolean);
      if (parts.length > 0) {
        details = parts.join(' · ');
      }
    }

    parsed.push({ name, sizeBytes, details });
  }

  parsed.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  return parsed;
}

export function parseOpenAiModels(data: unknown): LlmModelInfo[] {
  if (!data || typeof data !== 'object') {
    return [];
  }
  const entries = (data as { data?: unknown }).data;
  if (!Array.isArray(entries)) {
    return [];
  }

  const parsed: LlmModelInfo[] = [];
  for (const item of entries) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const id = (item as Record<string, unknown>)['id'];
    if (typeof id === 'string' && id.trim().length > 0) {
      parsed.push({ name: id.trim() });
    }
  }

  parsed.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
  return parsed;
}

export async function consumeOllamaStream(
  response: Response,
  onDelta: (chunk: string) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Brak strumienia odpowiedzi z serwera Ollama.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }
    const parsed = JSON.parse(trimmed) as {
      message?: { content?: string };
      error?: string;
    };
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    if (parsed.message?.content) {
      onDelta(parsed.message.content);
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex >= 0) {
      processLine(buffer.slice(0, newlineIndex));
      buffer = buffer.slice(newlineIndex + 1);
      newlineIndex = buffer.indexOf('\n');
    }
  }

  processLine(buffer + decoder.decode());
}

export async function consumeOpenAiStream(
  response: Response,
  onDelta: (chunk: string) => void,
): Promise<void> {
  if (!response.body) {
    throw new Error('Brak strumienia odpowiedzi z lokalnego serwera OpenAI API.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processLine = (rawLine: string): boolean => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) {
      return false;
    }
    const payload = line.slice(5).trim();
    if (payload === '[DONE]') {
      return true;
    }
    if (payload.length === 0) {
      return false;
    }
    const parsed = JSON.parse(payload) as {
      choices?: Array<{ delta?: { content?: string } }>;
      error?: { message?: string };
    };
    if (parsed.error?.message) {
      throw new Error(parsed.error.message);
    }
    const deltaContent = parsed.choices?.[0]?.delta?.content;
    if (typeof deltaContent === 'string' && deltaContent.length > 0) {
      onDelta(deltaContent);
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    let newlineIndex = buffer.indexOf('\n');
    while (newlineIndex >= 0) {
      const line = buffer.slice(0, newlineIndex);
      buffer = buffer.slice(newlineIndex + 1);
      if (processLine(line)) {
        return;
      }
      newlineIndex = buffer.indexOf('\n');
    }
  }

  const remaining = buffer + decoder.decode();
  if (remaining.trim().length > 0) {
    processLine(remaining);
  }
}
