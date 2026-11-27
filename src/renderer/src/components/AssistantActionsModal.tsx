import { useEffect, useState } from 'react';
import type {
  CreateInboxNoteResponse,
  LlmConfig,
  VaultScanResult,
} from '../../../shared/ipc';
import { useModalDialog } from '../hooks/useModalDialog';
import { RecentSummaryTab } from './actions/RecentSummaryTab';
import { TemplateNoteTab } from './actions/TemplateNoteTab';

export type AssistantActionTab = 'summary' | 'template';

interface AssistantActionsModalProps {
  open: boolean;
  initialTab: AssistantActionTab;
  vault: VaultScanResult | null;
  llmConfig: LlmConfig;
  onClose: () => void;
  onNoteCreated: (created: CreateInboxNoteResponse) => Promise<void>;
  onOpenSettings: () => void;
}

export function AssistantActionsModal({
  open,
  initialTab,
  vault,
  llmConfig,
  onClose,
  onNoteCreated,
  onOpenSettings,
}: AssistantActionsModalProps) {
  const dialogRef = useModalDialog(open, onClose);
  const [activeTab, setActiveTab] = useState<AssistantActionTab>(initialTab);

  const isLlmConfigured =
    llmConfig.baseUrl.trim().length > 0 && llmConfig.model.trim().length > 0;

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [initialTab, open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="actions-dialog-title"
      className="settings-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="flex items-center justify-between gap-3 border-b border-[var(--border-default)] px-5 py-3.5">
        <div>
          <h1
            id="actions-dialog-title"
            className="text-base font-semibold text-[var(--text-primary)]"
          >
            Akcje Asystenta Życia (AI-Inbox/)
          </h1>
          <p className="mt-0.5 text-[0.75rem] text-[var(--text-muted)]">
            Bezpieczne narzędzia zapisujące wyłącznie nowe pliki w{' '}
            <code className="font-mono">AI-Inbox/</code>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close('cancel')}
          className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--text-primary)]"
        >
          Zamknij
        </button>
      </div>

      <div className="flex gap-2 border-b border-[var(--border-default)] bg-[var(--surface-subtle)] px-5 py-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          aria-pressed={activeTab === 'summary'}
          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'summary'
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'border-[var(--border-default)] bg-[var(--surface-panel)] text-[var(--text-secondary)]'
          }`}
        >
          Podsumuj ostatnie N dni
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('template')}
          aria-pressed={activeTab === 'template'}
          className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
            activeTab === 'template'
              ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
              : 'border-[var(--border-default)] bg-[var(--surface-panel)] text-[var(--text-secondary)]'
          }`}
        >
          Nowa notatka z szablonu
        </button>
      </div>

      <div className="pane-scroll flex flex-col gap-4 p-5">
        {!vault && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warn-fg)]"
          >
            Najpierw podłącz swój folder Obsidian Vault, aby uruchamiać akcje.
          </div>
        )}

        {activeTab === 'summary' ? (
          <RecentSummaryTab
            hasVault={Boolean(vault)}
            isLlmConfigured={isLlmConfigured}
            onNoteCreated={onNoteCreated}
            onOpenSettings={() => {
              dialogRef.current?.close();
              onOpenSettings();
            }}
          />
        ) : (
          <TemplateNoteTab
            hasVault={Boolean(vault)}
            onNoteCreated={onNoteCreated}
            onCancel={() => dialogRef.current?.close('cancel')}
          />
        )}
      </div>
    </dialog>
  );
}
