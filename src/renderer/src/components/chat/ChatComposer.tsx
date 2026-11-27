import type { FormEvent, KeyboardEvent, RefObject } from 'react';

interface ChatComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  question: string;
  isStreaming: boolean;
  submitError: string | null;
  onChangeQuestion: (value: string) => void;
  onSubmit: () => Promise<void>;
  onAbort: () => Promise<void>;
}

export function ChatComposer({
  inputRef,
  question,
  isStreaming,
  submitError,
  onChangeQuestion,
  onSubmit,
  onAbort,
}: ChatComposerProps) {
  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onSubmit();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void onSubmit();
    }
  };

  return (
    <form
      onSubmit={handleFormSubmit}
      aria-label="Wyślij pytanie do asystenta AI"
      className="border-t border-[var(--border-default)] p-3"
    >
      {submitError && (
        <div
          role="alert"
          className="mb-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-2.5 py-2 text-xs text-[var(--status-err-fg)]"
        >
          {submitError}
        </div>
      )}

      <label htmlFor="chat-question-input" className="sr-only">
        Pytanie do lokalnego asystenta AI
      </label>
      <textarea
        ref={inputRef}
        id="chat-question-input"
        name="question"
        rows={3}
        value={question}
        onChange={(event) => onChangeQuestion(event.target.value)}
        onKeyDown={handleKeyDown}
        disabled={isStreaming}
        placeholder="Zadaj pytanie o notatki... (Enter wysyła, Shift+Enter nowa linia)"
        className="w-full resize-y rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] disabled:cursor-wait disabled:opacity-70"
      />

      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-[0.6875rem] text-[var(--text-muted)]">
          100% lokalnie · zapis tylko w AI-Inbox/
        </span>
        {isStreaming ? (
          <button
            type="button"
            onClick={() => void onAbort()}
            className="cursor-pointer rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-err-fg)]"
          >
            Zatrzymaj
          </button>
        ) : (
          <button
            type="submit"
            className="btn-primary cursor-pointer rounded-lg px-3.5 py-1.5 text-xs font-medium"
          >
            Wyślij
          </button>
        )}
      </div>
    </form>
  );
}
