import { useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  CreateInboxNoteResponse,
  SummarizeRecentDaysResponse,
} from '../../../../shared/ipc';

interface RecentSummaryTabProps {
  hasVault: boolean;
  isLlmConfigured: boolean;
  onNoteCreated: (created: CreateInboxNoteResponse) => Promise<void>;
  onOpenSettings: () => void;
}

const QUICK_DAY_PRESETS = [3, 7, 14, 30];

export function RecentSummaryTab({
  hasVault,
  isLlmConfigured,
  onNoteCreated,
  onOpenSettings,
}: RecentSummaryTabProps) {
  const [days, setDays] = useState(7);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SummarizeRecentDaysResponse | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);

  const runSummary = async (saveToInbox: boolean) => {
    setError(null);
    setResult(null);
    setIsSummarizing(true);

    try {
      const response = await window.api.assistant.summarizeRecentDays({
        days,
        saveToInbox,
      });
      setResult(response);
      if (response.savedNote) {
        await onNoteCreated(response.savedNote);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się wygenerować podsumowania ostatnich dni.',
      );
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSavePreview = async () => {
    if (!result || result.savedNote) {
      return;
    }
    setIsSaving(true);
    setError(null);

    try {
      const saved = await window.api.assistant.createInboxNote({
        template: 'daily-summary',
        title: result.suggestedTitle,
        body: result.summaryBody,
        tags: ['ai-inbox', 'podsumowanie'],
        sourcePaths: result.sources.map((s) => s.relativePath),
        periodDays: result.periodDays,
      });
      setResult({ ...result, savedNote: saved });
      await onNoteCreated(saved);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się zapisać podsumowania w AI-Inbox/.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {!isLlmConfigured && (
        <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3.5 text-xs text-[var(--status-warn-fg)]">
          <p className="font-semibold">Wymagana konfiguracja lokalnego LLM</p>
          <p className="mt-1">
            Podsumowanie ostatnich dni korzysta z lokalnego modelu LLM.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-2 cursor-pointer rounded-lg border border-[var(--status-warn-border)] bg-[var(--surface-panel)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]"
          >
            Otwórz Ustawienia LLM
          </button>
        </div>
      )}

      <div className="space-y-2">
        <label
          htmlFor="summary-days-input"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Zakres dni do podsumowania (1–90)
        </label>
        <p
          id="summary-days-hint"
          className="text-[0.75rem] text-[var(--text-muted)]"
        >
          Wyszukuje notatki dzienne po dacie w nazwie / YAML (
          <code className="font-mono">YYYY-MM-DD</code>) lub ostatnio
          zmodyfikowane pliki z pominięciem{' '}
          <code className="font-mono">AI-Inbox/</code>.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <input
            id="summary-days-input"
            type="number"
            min={1}
            max={90}
            value={days}
            onChange={(event) => {
              const parsed = Number(event.target.value);
              if (Number.isFinite(parsed)) {
                setDays(Math.min(90, Math.max(1, Math.floor(parsed))));
              }
            }}
            aria-describedby="summary-days-hint"
            className="w-24 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-1.5 text-xs text-[var(--text-primary)]"
          />
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DAY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setDays(preset)}
                className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs font-medium ${
                  days === preset
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-accent)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-subtle)] text-[var(--text-secondary)]'
                }`}
              >
                {preset} dni
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void runSummary(false)}
          disabled={!hasVault || !isLlmConfigured || isSummarizing}
          className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSummarizing ? 'Generowanie...' : 'Wygeneruj podgląd'}
        </button>
        <button
          type="button"
          onClick={() => void runSummary(true)}
          disabled={!hasVault || !isLlmConfigured || isSummarizing}
          className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSummarizing
            ? 'Generowanie i zapis...'
            : 'Generuj i zapisz w AI-Inbox/'}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-fg)]"
        >
          {error}
        </div>
      )}

      {result && (
        <section className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-[var(--text-primary)]">
                {result.suggestedTitle}
              </h2>
              <p className="mt-0.5 text-[0.75rem] text-[var(--text-muted)]">
                Okres: {result.dateFrom} – {result.dateTo} · Źródła:{' '}
                {result.sources.length}
              </p>
            </div>

            {result.savedNote ? (
              <span
                role="status"
                className="rounded-full border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-2.5 py-1 text-[0.75rem] font-medium text-[var(--status-ok-fg)]"
              >
                Zapisano: {result.savedNote.relativePath}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleSavePreview()}
                disabled={isSaving}
                className="btn-primary cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium disabled:cursor-wait disabled:opacity-60"
              >
                {isSaving
                  ? 'Zapisywanie...'
                  : 'Zatwierdź i zapisz w AI-Inbox/'}
              </button>
            )}
          </div>

          <div className="chat-prose rounded-lg border border-[var(--border-default)] bg-[var(--surface-panel)] p-3.5">
            <Markdown remarkPlugins={[remarkGfm]}>
              {result.summaryBody}
            </Markdown>
          </div>

          <div className="text-[0.75rem] text-[var(--text-muted)]">
            <span>Przeanalizowane notatki: </span>
            {result.sources.map((src, idx) => (
              <span key={src.relativePath}>
                {idx > 0 ? ', ' : ''}
                <code className="font-mono text-[var(--text-secondary)]">
                  {src.relativePath}
                </code>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
