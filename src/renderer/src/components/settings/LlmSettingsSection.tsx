import type {
  LlmModelInfo,
  LlmProvider,
  LlmTestConnectionResponse,
} from '../../../../shared/ipc';

interface LlmSettingsSectionProps {
  provider: LlmProvider;
  baseUrl: string;
  model: string;
  embeddingModel: string;
  models: LlmModelInfo[];
  isTesting: boolean;
  testResult: LlmTestConnectionResponse | null;
  onChangeProvider: (provider: LlmProvider) => void;
  onChangeBaseUrl: (url: string) => void;
  onChangeModel: (model: string) => void;
  onChangeEmbeddingModel: (embeddingModel: string) => void;
  onApplyPreset: (provider: LlmProvider, url: string) => void;
  onTestConnection: () => Promise<void>;
}

function formatModelSize(sizeBytes?: number): string {
  if (!sizeBytes || sizeBytes <= 0) {
    return '';
  }
  const gb = sizeBytes / (1024 * 1024 * 1024);
  if (gb >= 1) {
    return `${gb.toFixed(1)} GB`;
  }
  return `${Math.round(sizeBytes / (1024 * 1024))} MB`;
}

export function LlmSettingsSection({
  provider,
  baseUrl,
  model,
  embeddingModel,
  models,
  isTesting,
  testResult,
  onChangeProvider,
  onChangeBaseUrl,
  onChangeModel,
  onChangeEmbeddingModel,
  onApplyPreset,
  onTestConnection,
}: LlmSettingsSectionProps) {
  const hasCurrentModelInList =
    model.trim().length > 0 &&
    models.some((item) => item.name === model.trim());
  const hasCurrentEmbeddingInList =
    embeddingModel.trim().length > 0 &&
    models.some((item) => item.name === embeddingModel.trim());

  return (
    <>
      <fieldset className="space-y-2 border-0 p-0">
        <legend className="text-xs font-semibold text-[var(--text-primary)]">
          Protokół lokalnego serwera LLM
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label
            htmlFor="provider-ollama"
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
              provider === 'ollama'
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                : 'border-[var(--border-default)] bg-[var(--surface-subtle)]'
            }`}
          >
            <input
              id="provider-ollama"
              type="radio"
              name="llmProvider"
              value="ollama"
              checked={provider === 'ollama'}
              onChange={() => onChangeProvider('ollama')}
              className="mt-0.5"
            />
            <span>
              <span className="block font-semibold text-[var(--text-primary)]">
                Ollama API
              </span>
              <span className="mt-0.5 block text-[var(--text-secondary)]">
                Endpointy <code>/api/tags</code>, <code>/api/chat</code>,{' '}
                <code>/api/embed</code>
              </span>
            </span>
          </label>

          <label
            htmlFor="provider-openai"
            className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
              provider === 'openai-compatible'
                ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                : 'border-[var(--border-default)] bg-[var(--surface-subtle)]'
            }`}
          >
            <input
              id="provider-openai"
              type="radio"
              name="llmProvider"
              value="openai-compatible"
              checked={provider === 'openai-compatible'}
              onChange={() => onChangeProvider('openai-compatible')}
              className="mt-0.5"
            />
            <span>
              <span className="block font-semibold text-[var(--text-primary)]">
                OpenAI-compatible
              </span>
              <span className="mt-0.5 block text-[var(--text-secondary)]">
                LM Studio, llama.cpp (<code>/v1/chat/completions</code>,{' '}
                <code>/v1/embeddings</code>)
              </span>
            </span>
          </label>
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="llm-base-url"
            className="text-xs font-semibold text-[var(--text-primary)]"
          >
            Adres lokalnego API LLM
          </label>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onApplyPreset('ollama', 'http://localhost:11434')}
              className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[0.6875rem] text-[var(--text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--text-primary)]"
            >
              Ustaw Ollama (11434)
            </button>
            <button
              type="button"
              onClick={() =>
                onApplyPreset('openai-compatible', 'http://localhost:1234/v1')
              }
              className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[0.6875rem] text-[var(--text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--text-primary)]"
            >
              Ustaw LM Studio (1234)
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="llm-base-url"
            name="baseUrl"
            type="url"
            value={baseUrl}
            onChange={(event) => onChangeBaseUrl(event.target.value)}
            placeholder={
              provider === 'ollama'
                ? 'http://localhost:11434'
                : 'http://localhost:1234/v1'
            }
            autoFocus
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="llm-base-url-help"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          <button
            type="button"
            onClick={() => void onTestConnection()}
            disabled={isTesting}
            className="shrink-0 cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-wait disabled:opacity-60"
          >
            {isTesting ? 'Testowanie...' : 'Testuj i pobierz modele'}
          </button>
        </div>
        <p
          id="llm-base-url-help"
          className="text-[0.75rem] text-[var(--text-muted)]"
        >
          Akceptowane są wyłącznie adresy lokalne (
          <code className="font-mono">localhost</code>,{' '}
          <code className="font-mono">127.0.0.1</code> lub sieć LAN).
        </p>
      </div>

      {testResult && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-xl border px-3.5 py-2.5 text-xs ${
            testResult.ok
              ? 'border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]'
              : 'border-[var(--status-err-border)] bg-[var(--status-err-bg)] text-[var(--status-err-fg)]'
          }`}
        >
          {testResult.ok ? (
            <p>
              <strong>Połączenie aktywne</strong> ({testResult.latencyMs} ms) —
              wykryto lokalnych modeli:{' '}
              <strong>{testResult.models.length}</strong>.
            </p>
          ) : (
            <p>
              <strong>Błąd połączenia: </strong>
              {testResult.error}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2">
        <label
          htmlFor={models.length > 0 ? 'llm-model-select' : 'llm-model-input'}
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Lokalny model czatu (LLM)
        </label>

        {models.length > 0 ? (
          <select
            id="llm-model-select"
            name="model"
            value={model}
            onChange={(event) => onChangeModel(event.target.value)}
            aria-describedby="llm-model-help"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            {!hasCurrentModelInList && model.trim().length > 0 && (
              <option value={model.trim()}>
                {model.trim()} (zapisany ręcznie)
              </option>
            )}
            {models.map((item) => {
              const meta = [item.details, formatModelSize(item.sizeBytes)]
                .filter(Boolean)
                .join(' · ');
              return (
                <option key={item.name} value={item.name}>
                  {meta ? `${item.name} (${meta})` : item.name}
                </option>
              );
            })}
          </select>
        ) : (
          <input
            id="llm-model-input"
            name="model"
            type="text"
            value={model}
            onChange={(event) => onChangeModel(event.target.value)}
            placeholder="Nazwa lokalnego modelu czatu (pobierz z serwera lub wpisz)"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="llm-model-help"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        )}

        <p
          id="llm-model-help"
          className="text-[0.75rem] text-[var(--text-muted)]"
        >
          {models.length > 0
            ? 'Wybierz jeden z lokalnych modeli wykrytych na serwerze.'
            : 'Kliknij „Testuj i pobierz modele”, aby pobrać listę lokalnych modeli.'}
        </p>
      </div>

      <div className="space-y-2">
        <label
          htmlFor={
            models.length > 0 ? 'llm-embedding-select' : 'llm-embedding-input'
          }
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Model embeddingowy (opcjonalny — wyszukiwanie wektorowe + FTS5)
        </label>

        {models.length > 0 ? (
          <select
            id="llm-embedding-select"
            name="embeddingModel"
            value={embeddingModel}
            onChange={(event) => onChangeEmbeddingModel(event.target.value)}
            aria-describedby="llm-embedding-help"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-primary)]"
          >
            <option value="">
              Brak — tylko wyszukiwanie pełnotekstowe FTS5
            </option>
            {!hasCurrentEmbeddingInList && embeddingModel.trim().length > 0 && (
              <option value={embeddingModel.trim()}>
                {embeddingModel.trim()} (zapisany ręcznie)
              </option>
            )}
            {models.map((item) => (
              <option key={item.name} value={item.name}>
                {item.name}
              </option>
            ))}
          </select>
        ) : (
          <input
            id="llm-embedding-input"
            name="embeddingModel"
            type="text"
            value={embeddingModel}
            onChange={(event) => onChangeEmbeddingModel(event.target.value)}
            placeholder="Opcjonalnie np. nomic-embed-text lub bge-m3 (puste = tylko FTS5)"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby="llm-embedding-help"
            className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
        )}

        <p
          id="llm-embedding-help"
          className="text-[0.75rem] text-[var(--text-muted)]"
        >
          Wypełnij, aby włączyć hybrydowe wyszukiwanie RAG (SQLite FTS5 +
          podobieństwo kosinusowe). Pozostaw puste dla samego FTS5.
        </p>
      </div>
    </>
  );
}
