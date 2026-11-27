import { useEffect, useState, type FormEvent } from 'react';
import type {
  DesktopConfig,
  DesktopStatus,
  IndexStatus,
  LlmConfig,
  LlmModelInfo,
  LlmProvider,
  LlmTestConnectionResponse,
  VaultScanResult,
} from '../../../shared/ipc';
import { useModalDialog } from '../hooks/useModalDialog';
import { DesktopSettingsSection } from './settings/DesktopSettingsSection';
import { LlmSettingsSection } from './settings/LlmSettingsSection';
import { VaultIndexSection } from './settings/VaultIndexSection';

interface SettingsModalProps {
  open: boolean;
  llmConfig: LlmConfig;
  vault: VaultScanResult | null;
  indexStatus: IndexStatus;
  desktopStatus: DesktopStatus;
  onClose: () => void;
  onSaveLlmConfig: (config: LlmConfig) => Promise<void>;
  onSaveDesktopConfig: (config: DesktopConfig) => Promise<void>;
  onSelectVaultFolder: () => Promise<void>;
  onRebuildIndex: () => Promise<void>;
}

export function SettingsModal({
  open,
  llmConfig,
  vault,
  indexStatus,
  desktopStatus,
  onClose,
  onSaveLlmConfig,
  onSaveDesktopConfig,
  onSelectVaultFolder,
  onRebuildIndex,
}: SettingsModalProps) {
  const dialogRef = useModalDialog(open, onClose);

  const [provider, setProvider] = useState<LlmProvider>(llmConfig.provider);
  const [baseUrl, setBaseUrl] = useState(llmConfig.baseUrl);
  const [model, setModel] = useState(llmConfig.model);
  const [embeddingModel, setEmbeddingModel] = useState(
    llmConfig.embeddingModel,
  );
  const [globalShortcut, setGlobalShortcut] = useState(
    desktopStatus.globalShortcut,
  );
  const [minimizeToTray, setMinimizeToTray] = useState(
    desktopStatus.minimizeToTray,
  );

  const [models, setModels] = useState<LlmModelInfo[]>([]);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] =
    useState<LlmTestConnectionResponse | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setProvider(llmConfig.provider);
      setBaseUrl(llmConfig.baseUrl);
      setModel(llmConfig.model);
      setEmbeddingModel(llmConfig.embeddingModel);
      setGlobalShortcut(desktopStatus.globalShortcut);
      setMinimizeToTray(desktopStatus.minimizeToTray);
      setSaveError(null);
      setTestResult(null);
    }
  }, [desktopStatus, llmConfig, open]);

  const handleTestConnection = async () => {
    setIsTesting(true);
    setSaveError(null);
    setTestResult(null);

    try {
      const result = await window.api.llm.testConnection({ provider, baseUrl });
      setTestResult(result);
      if (result.ok) {
        setBaseUrl(result.baseUrl);
        setModels(result.models);
        if (
          result.models.length > 0 &&
          (!model.trim() ||
            !result.models.some((item) => item.name === model.trim()))
        ) {
          setModel(result.models[0].name);
        }
      }
    } catch (error) {
      setTestResult({
        ok: false,
        provider,
        baseUrl,
        models: [],
        latencyMs: 0,
        error:
          error instanceof Error
            ? error.message
            : 'Nieznany błąd podczas testu połączenia.',
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaveError(null);
    setIsSaving(true);

    try {
      await onSaveLlmConfig({
        provider,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        embeddingModel: embeddingModel.trim(),
      });
      await onSaveDesktopConfig({
        globalShortcut: globalShortcut.trim(),
        minimizeToTray,
      });
      dialogRef.current?.close('saved');
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Nie udało się zapisać ustawień aplikacji.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-dialog-title"
      className="settings-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-3.5">
        <h1
          id="settings-dialog-title"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          Ustawienia aplikacji, LLM i indeksu RAG
        </h1>
        <button
          type="button"
          onClick={() => dialogRef.current?.close('cancel')}
          className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--color-accent)] hover:text-[var(--text-primary)]"
        >
          Zamknij
        </button>
      </div>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        aria-labelledby="settings-dialog-title"
        className="pane-scroll flex flex-col gap-5 p-5"
      >
        <VaultIndexSection
          vault={vault}
          indexStatus={indexStatus}
          onSelectVaultFolder={onSelectVaultFolder}
          onRebuildIndex={onRebuildIndex}
        />

        <LlmSettingsSection
          provider={provider}
          baseUrl={baseUrl}
          model={model}
          embeddingModel={embeddingModel}
          models={models}
          isTesting={isTesting}
          testResult={testResult}
          onChangeProvider={(next) => {
            setProvider(next);
            setTestResult(null);
          }}
          onChangeBaseUrl={(next) => {
            setBaseUrl(next);
            setSaveError(null);
          }}
          onChangeModel={(next) => {
            setModel(next);
            setSaveError(null);
          }}
          onChangeEmbeddingModel={setEmbeddingModel}
          onApplyPreset={(presetProvider, presetUrl) => {
            setProvider(presetProvider);
            setBaseUrl(presetUrl);
            setTestResult(null);
            setSaveError(null);
          }}
          onTestConnection={handleTestConnection}
        />

        <DesktopSettingsSection
          desktopStatus={desktopStatus}
          globalShortcut={globalShortcut}
          minimizeToTray={minimizeToTray}
          onChangeShortcut={setGlobalShortcut}
          onChangeMinimizeToTray={setMinimizeToTray}
        />

        {saveError && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-fg)]"
          >
            {saveError}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-default)] pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close('cancel')}
            className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--color-accent)]"
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs font-medium disabled:cursor-wait disabled:opacity-60"
          >
            {isSaving ? 'Zapisywanie...' : 'Zapisz ustawienia'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
