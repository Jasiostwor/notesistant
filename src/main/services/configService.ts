import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app } from 'electron';
import type { DesktopConfig, LlmConfig, LlmProvider } from '../../shared/ipc';

export interface AppConfig {
  vaultPath: string | null;
  llm: LlmConfig;
  desktop: DesktopConfig;
}

const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'ollama',
  baseUrl: '',
  model: '',
  embeddingModel: '',
};

const DEFAULT_DESKTOP_CONFIG: DesktopConfig = {
  globalShortcut: 'CommandOrControl+Shift+Space',
  minimizeToTray: true,
};

const DEFAULT_CONFIG: AppConfig = {
  vaultPath: null,
  llm: { ...DEFAULT_LLM_CONFIG },
  desktop: { ...DEFAULT_DESKTOP_CONFIG },
};

function getConfigFilePath(): string {
  return join(app.getPath('userData'), 'config.json');
}

function parseProvider(value: unknown): LlmProvider {
  return value === 'openai-compatible' ? 'openai-compatible' : 'ollama';
}

function parseLlmConfig(raw: unknown): LlmConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_LLM_CONFIG };
  }
  const record = raw as Record<string, unknown>;
  return {
    provider: parseProvider(record['provider']),
    baseUrl:
      typeof record['baseUrl'] === 'string' ? record['baseUrl'].trim() : '',
    model: typeof record['model'] === 'string' ? record['model'].trim() : '',
    embeddingModel:
      typeof record['embeddingModel'] === 'string'
        ? record['embeddingModel'].trim()
        : '',
  };
}

function parseDesktopConfig(raw: unknown): DesktopConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DESKTOP_CONFIG };
  }
  const record = raw as Record<string, unknown>;
  return {
    globalShortcut:
      typeof record['globalShortcut'] === 'string'
        ? record['globalShortcut'].trim()
        : DEFAULT_DESKTOP_CONFIG.globalShortcut,
    minimizeToTray:
      typeof record['minimizeToTray'] === 'boolean'
        ? record['minimizeToTray']
        : DEFAULT_DESKTOP_CONFIG.minimizeToTray,
  };
}

export async function readAppConfig(): Promise<AppConfig> {
  const filePath = getConfigFilePath();
  try {
    const raw = await readFile(filePath, 'utf-8');
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      return {
        vaultPath:
          typeof record['vaultPath'] === 'string' &&
          record['vaultPath'].trim().length > 0
            ? record['vaultPath']
            : null,
        llm: parseLlmConfig(record['llm']),
        desktop: parseDesktopConfig(record['desktop']),
      };
    }
    return {
      vaultPath: DEFAULT_CONFIG.vaultPath,
      llm: { ...DEFAULT_LLM_CONFIG },
      desktop: { ...DEFAULT_DESKTOP_CONFIG },
    };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code === 'ENOENT') {
      return {
        vaultPath: DEFAULT_CONFIG.vaultPath,
        llm: { ...DEFAULT_LLM_CONFIG },
        desktop: { ...DEFAULT_DESKTOP_CONFIG },
      };
    }
    return {
      vaultPath: DEFAULT_CONFIG.vaultPath,
      llm: { ...DEFAULT_LLM_CONFIG },
      desktop: { ...DEFAULT_DESKTOP_CONFIG },
    };
  }
}

export async function updateAppConfig(
  patch: Partial<AppConfig>,
): Promise<AppConfig> {
  const current = await readAppConfig();
  const next: AppConfig = {
    vaultPath:
      patch.vaultPath !== undefined ? patch.vaultPath : current.vaultPath,
    llm: patch.llm !== undefined ? parseLlmConfig(patch.llm) : current.llm,
    desktop:
      patch.desktop !== undefined
        ? parseDesktopConfig(patch.desktop)
        : current.desktop,
  };

  const userDataDir = app.getPath('userData');
  await mkdir(userDataDir, { recursive: true });

  const filePath = getConfigFilePath();
  const tempPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(next, null, 2), 'utf-8');
  await rename(tempPath, filePath);

  return next;
}
