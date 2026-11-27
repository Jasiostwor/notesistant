import { useCallback, useState } from 'react';
import type { PingResponse } from '../../../shared/ipc';

export interface PingState {
  status: 'idle' | 'loading' | 'success' | 'error';
  response: PingResponse | null;
  latencyMs: number | null;
  error: string | null;
}

const INITIAL_PING_STATE: PingState = {
  status: 'idle',
  response: null,
  latencyMs: null,
  error: null,
};

export function useIpcPing() {
  const [pingState, setPingState] = useState<PingState>(INITIAL_PING_STATE);

  const ping = useCallback(async (message?: string) => {
    setPingState((prev) => ({ ...prev, status: 'loading', error: null }));

    if (typeof window.api?.app?.ping !== 'function') {
      setPingState({
        status: 'error',
        response: null,
        latencyMs: null,
        error:
          'Obiekt window.api.app.ping jest niedostępny. Uruchom aplikację w oknie Electron.',
      });
      return;
    }

    const startedAt = performance.now();
    try {
      const response = await window.api.app.ping(
        message ? { message } : undefined,
      );
      const latencyMs = Math.max(0, Math.round(performance.now() - startedAt));
      setPingState({ status: 'success', response, latencyMs, error: null });
    } catch (error) {
      setPingState({
        status: 'error',
        response: null,
        latencyMs: null,
        error:
          error instanceof Error
            ? error.message
            : 'Nieznany błąd podczas wywołania kanału app:ping.',
      });
    }
  }, []);

  return { pingState, ping };
}
