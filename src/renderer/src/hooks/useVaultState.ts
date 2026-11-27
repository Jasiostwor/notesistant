import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CreateInboxNoteResponse,
  VaultNote,
  VaultScanResult,
} from '../../../shared/ipc';

const MAX_HISTORY_ENTRIES = 30;

export function useVaultState() {
  const [vault, setVault] = useState<VaultScanResult | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [activeNote, setActiveNote] = useState<VaultNote | null>(null);
  const [isLoadingNote, setIsLoadingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  const noteRequestSeqRef = useRef(0);
  const selectedPathRef = useRef<string | null>(null);

  useEffect(() => {
    selectedPathRef.current = selectedPath;
  }, [selectedPath]);

  const loadNote = useCallback(async (relativePath: string) => {
    const requestId = ++noteRequestSeqRef.current;
    setSelectedPath(relativePath);
    setIsLoadingNote(true);
    setNoteError(null);

    try {
      const note = await window.api.vault.readNote({ relativePath });
      if (requestId === noteRequestSeqRef.current) {
        setActiveNote(note);
        setIsLoadingNote(false);
      }
    } catch (error) {
      if (requestId === noteRequestSeqRef.current) {
        setActiveNote(null);
        setNoteError(
          error instanceof Error
            ? error.message
            : 'Nieznany błąd podczas odczytu notatki.',
        );
        setIsLoadingNote(false);
      }
    }
  }, []);

  const selectNote = useCallback(
    (relativePath: string) => {
      if (relativePath === selectedPath && activeNote !== null) {
        return;
      }
      if (selectedPath && selectedPath !== relativePath) {
        setHistory((prev) =>
          [...prev, selectedPath].slice(-MAX_HISTORY_ENTRIES),
        );
      }
      void loadNote(relativePath);
    },
    [activeNote, loadNote, selectedPath],
  );

  const goBack = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) {
        return prev;
      }
      const previousPath = prev[prev.length - 1];
      if (previousPath) {
        void loadNote(previousPath);
      }
      return prev.slice(0, -1);
    });
  }, [loadNote]);

  const selectFolder = useCallback(async () => {
    setIsScanning(true);
    setVaultError(null);
    try {
      const selection = await window.api.vault.selectFolder();
      if (!selection.canceled && selection.vault) {
        setVault(selection.vault);
        setSelectedPath(null);
        setActiveNote(null);
        setNoteError(null);
        setHistory([]);
      }
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : 'Nie udało się otworzyć wybranego folderu Vault.',
      );
    } finally {
      setIsScanning(false);
    }
  }, []);

  const refreshVault = useCallback(async () => {
    setIsScanning(true);
    setVaultError(null);
    try {
      const scanned = await window.api.vault.scan();
      setVault(scanned);
      if (scanned && selectedPathRef.current) {
        const currentSelected = selectedPathRef.current;
        const stillExists = scanned.files.some(
          (file) => file.relativePath === currentSelected,
        );
        if (stillExists) {
          void loadNote(currentSelected);
        } else {
          setSelectedPath(null);
          setActiveNote(null);
          setNoteError(null);
        }
      }
    } catch (error) {
      setVaultError(
        error instanceof Error
          ? error.message
          : 'Nie udało się odświeżyć zawartości Vaulta.',
      );
    } finally {
      setIsScanning(false);
    }
  }, [loadNote]);

  const handleInboxNoteCreated = useCallback(
    async (created: CreateInboxNoteResponse) => {
      try {
        const scanned = await window.api.vault.scan();
        if (scanned) {
          setVault(scanned);
        }
      } catch {
        // File watcher also refreshes tree
      }
      await loadNote(created.relativePath);
    },
    [loadNote],
  );

  // Restore saved Vault automatically on launch
  useEffect(() => {
    let active = true;

    async function hydrateVault() {
      if (typeof window.api?.vault?.getConfig !== 'function') {
        return;
      }
      setIsScanning(true);
      try {
        const config = await window.api.vault.getConfig();
        if (!active) {
          return;
        }
        if (config.vaultPath && config.exists) {
          const scanned = await window.api.vault.scan();
          if (active) {
            setVault(scanned);
          }
        } else if (config.vaultPath && !config.exists) {
          setVaultError(
            `Zapisany katalog Vault nie jest dostępny: ${config.vaultPath}. Wybierz folder ponownie.`,
          );
        }
      } catch (error) {
        if (active) {
          setVaultError(
            error instanceof Error
              ? error.message
              : 'Nie udało się wczytać konfiguracji Vaulta.',
          );
        }
      } finally {
        if (active) {
          setIsScanning(false);
        }
      }
    }

    void hydrateVault();
    return () => {
      active = false;
    };
  }, []);

  // Refresh tree and active note automatically when chokidar reports disk changes
  useEffect(() => {
    if (typeof window.api?.vault?.onChanged !== 'function') {
      return;
    }

    return window.api.vault.onChanged((event) => {
      void window.api.vault
        .scan()
        .then((scanned) => {
          if (scanned) {
            setVault(scanned);
          }
        })
        .catch(() => {
          // Ignore transient scan error during live edits
        });

      if (selectedPathRef.current === event.relativePath) {
        if (event.kind === 'unlink') {
          setSelectedPath(null);
          setActiveNote(null);
          setNoteError(null);
        } else {
          void loadNote(event.relativePath);
        }
      }
    });
  }, [loadNote]);

  return {
    vault,
    isScanning,
    vaultError,
    selectedPath,
    activeNote,
    isLoadingNote,
    noteError,
    canGoBack: history.length > 0,
    selectFolder,
    refreshVault,
    selectNote,
    goBack,
    handleInboxNoteCreated,
  };
}
