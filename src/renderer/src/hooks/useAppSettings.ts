import { useCallback, useEffect, useState } from 'react';
import type {
  DesktopConfig,
  DesktopStatus,
  IndexStatus,
  LlmConfig,
} from '../../../shared/ipc';

const INITIAL_LLM_CONFIG: LlmConfig = {
  provider: 'ollama',
  baseUrl: '',
  model: '',
  embeddingModel: '',
};

const INITIAL_INDEX_STATUS: IndexStatus = {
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

const INITIAL_DESKTOP_STATUS: DesktopStatus = {
  globalShortcut: 'CommandOrControl+Shift+Space',
  minimizeToTray: true,
  shortcutRegistered: false,
  shortcutError: null,
  trayActive: false,
};

export function useAppSettings() {
  const [llmConfig, setLlmConfig] = useState<LlmConfig>(INITIAL_LLM_CONFIG);
  const [indexStatus, setIndexStatus] =
    useState<IndexStatus>(INITIAL_INDEX_STATUS);
  const [desktopStatus, setDesktopStatus] = useState<DesktopStatus>(
    INITIAL_DESKTOP_STATUS,
  );

  const saveLlmConfig = useCallback(async (nextConfig: LlmConfig) => {
    const saved = await window.api.llm.saveConfig(nextConfig);
    setLlmConfig(saved);
  }, []);

  const saveDesktopConfig = useCallback(async (nextConfig: DesktopConfig) => {
    const updated = await window.api.desktop.saveConfig(nextConfig);
    setDesktopStatus(updated);
  }, []);

  const rebuildIndex = useCallback(async () => {
    const updated = await window.api.index.rebuild({ force: true });
    setIndexStatus(updated);
  }, []);

  useEffect(() => {
    let active = true;

    async function hydrate() {
      if (typeof window.api?.llm?.getConfig === 'function') {
        try {
          const saved = await window.api.llm.getConfig();
          if (active) {
            setLlmConfig(saved);
          }
        } catch {
          // Keep default config
        }
      }
      if (typeof window.api?.desktop?.getStatus === 'function') {
        try {
          const dStatus = await window.api.desktop.getStatus();
          if (active) {
            setDesktopStatus(dStatus);
          }
        } catch {
          // Keep initial status
        }
      }
      if (typeof window.api?.index?.getStatus === 'function') {
        try {
          const iStatus = await window.api.index.getStatus();
          if (active) {
            setIndexStatus(iStatus);
          }
        } catch {
          // Keep initial status
        }
      }
    }

    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window.api?.index?.onStatus !== 'function') {
      return;
    }
    return window.api.index.onStatus((status) => {
      setIndexStatus(status);
    });
  }, []);

  return {
    llmConfig,
    indexStatus,
    desktopStatus,
    saveLlmConfig,
    saveDesktopConfig,
    rebuildIndex,
  };
}
