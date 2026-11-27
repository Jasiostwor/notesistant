import { useState, type FormEvent } from 'react';
import type {
  CreateInboxNoteResponse,
  InboxNoteTemplate,
} from '../../../../shared/ipc';

interface TemplateNoteTabProps {
  hasVault: boolean;
  onNoteCreated: (created: CreateInboxNoteResponse) => Promise<void>;
  onCancel: () => void;
}

const TEMPLATE_OPTIONS: Array<{
  value: InboxNoteTemplate;
  label: string;
  description: string;
}> = [
  {
    value: 'note',
    label: 'Notatka ogólna',
    description: 'Frontmatter YAML + sekcja treści',
  },
  {
    value: 'meeting',
    label: 'Spotkanie',
    description: 'Uczestnicy, ustalenia i zadania',
  },
  {
    value: 'tasks',
    label: 'Zadania / Nawyki',
    description: 'Priorytety, checklista i refleksja',
  },
  {
    value: 'daily-summary',
    label: 'Podsumowanie',
    description: 'Struktura podsumowania z YAML',
  },
];

export function TemplateNoteTab({
  hasVault,
  onNoteCreated,
  onCancel,
}: TemplateNoteTabProps) {
  const [template, setTemplate] = useState<InboxNoteTemplate>('note');
  const [title, setTitle] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [body, setBody] = useState('');
  const [titleTouched, setTitleTouched] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdNote, setCreatedNote] =
    useState<CreateInboxNoteResponse | null>(null);

  const isTitleInvalid = titleTouched && title.trim().length < 2;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTitleTouched(true);
    setError(null);

    if (title.trim().length < 2) {
      setError('Podaj tytuł notatki (minimum 2 znaki).');
      return;
    }

    setIsCreating(true);
    try {
      const tags = tagsInput
        .split(/[,\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await window.api.assistant.createInboxNote({
        template,
        title: title.trim(),
        body,
        tags,
      });
      setCreatedNote(created);
      setTitle('');
      setBody('');
      setTagsInput('');
      setTitleTouched(false);
      await onNoteCreated(created);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Nie udało się utworzyć notatki w AI-Inbox/.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      noValidate
      className="space-y-4"
    >
      <fieldset className="space-y-2 border-0 p-0">
        <legend className="text-xs font-semibold text-[var(--text-primary)]">
          Szablon notatki (zapis wyłącznie w AI-Inbox/)
        </legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {TEMPLATE_OPTIONS.map((option) => (
            <label
              key={option.value}
              htmlFor={`tpl-${option.value}`}
              className={`flex cursor-pointer items-start gap-2 rounded-xl border p-2.5 text-xs ${
                template === option.value
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)]'
                  : 'border-[var(--border-default)] bg-[var(--surface-subtle)]'
              }`}
            >
              <input
                id={`tpl-${option.value}`}
                type="radio"
                name="inboxTemplate"
                value={option.value}
                checked={template === option.value}
                onChange={() => setTemplate(option.value)}
                className="mt-0.5"
              />
              <span>
                <span className="block font-semibold text-[var(--text-primary)]">
                  {option.label}
                </span>
                <span className="block text-[0.6875rem] text-[var(--text-secondary)]">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1">
        <label
          htmlFor="inbox-note-title"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Tytuł nowej notatki <span aria-hidden="true">*</span>
        </label>
        <span
          id="inbox-title-hint"
          className="block text-[0.75rem] text-[var(--text-muted)]"
        >
          Plik zostanie zapisany jako{' '}
          <code className="font-mono">
            AI-Inbox/{title.trim() || 'Tytuł'}.md
          </code>{' '}
          (bez nadpisywania istniejących plików).
        </span>
        <input
          id="inbox-note-title"
          name="title"
          type="text"
          required
          minLength={2}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            if (error) {
              setError(null);
            }
          }}
          onBlur={() => setTitleTouched(true)}
          aria-invalid={isTitleInvalid ? 'true' : 'false'}
          aria-describedby={
            isTitleInvalid
              ? 'inbox-title-hint inbox-title-error'
              : 'inbox-title-hint'
          }
          placeholder="Np. Plan tygodnia lub Notatka ze spotkania"
          className={`validated-field w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
            isTitleInvalid ? 'user-invalid-fallback' : ''
          }`}
        />
        {isTitleInvalid && (
          <p
            id="inbox-title-error"
            className="text-[0.75rem] text-[var(--status-err-fg)]"
          >
            Błąd: Podaj tytuł składający się z co najmniej 2 znaków.
          </p>
        )}
      </div>

      <div className="space-y-1">
        <label
          htmlFor="inbox-note-tags"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Dodatkowe tagi (opcjonalne, rozdzielone przecinkiem)
        </label>
        <input
          id="inbox-note-tags"
          name="tags"
          type="text"
          value={tagsInput}
          onChange={(event) => setTagsInput(event.target.value)}
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="np. projekt, priorytet, tydzień"
          className="w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="inbox-note-body"
          className="block text-xs font-semibold text-[var(--text-primary)]"
        >
          Treść początkowa (opcjonalna, Markdown)
        </label>
        <textarea
          id="inbox-note-body"
          name="body"
          rows={4}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder="Wpisz główne punkty, ustalenia lub listę zadań..."
          className="w-full resize-y rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3.5 py-2.5 text-xs text-[var(--status-err-fg)]"
        >
          {error}
        </div>
      )}

      {createdNote && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] px-3.5 py-2.5 text-xs text-[var(--status-ok-fg)]"
        >
          Utworzono nowy plik:{' '}
          <code className="font-mono font-semibold">
            {createdNote.relativePath}
          </code>
        </div>
      )}

      <div className="flex justify-end gap-2 border-t border-[var(--border-default)] pt-3">
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--text-primary)]"
        >
          Zamknij
        </button>
        <button
          type="submit"
          disabled={!hasVault || isCreating}
          className="btn-primary cursor-pointer rounded-lg px-4 py-2 text-xs font-medium disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isCreating ? 'Zapisywanie...' : 'Utwórz notatkę w AI-Inbox/'}
        </button>
      </div>
    </form>
  );
}
