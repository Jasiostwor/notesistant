import type { FrontmatterValue, VaultNote, WikiLink } from '../../../shared/ipc';

interface NoteMetadataHeaderProps {
  note: VaultNote;
  canGoBack: boolean;
  onGoBack: () => void;
  onSelectNote: (relativePath: string) => void;
}

const DATE_FORMATTER = new Intl.DateTimeFormat('pl-PL', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }
  return `${(kb / 1024).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return DATE_FORMATTER.format(date);
}

function renderFrontmatterValue(value: FrontmatterValue) {
  if (value === null) {
    return <span className="text-[var(--text-muted)]">—</span>;
  }
  if (typeof value === 'boolean') {
    return (
      <span className="rounded bg-[var(--surface-panel)] px-1.5 py-0.5 font-mono text-[0.75rem]">
        {value ? 'true' : 'false'}
      </span>
    );
  }
  if (typeof value === 'number' || typeof value === 'string') {
    return <span className="break-words">{String(value)}</span>;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) {
      return <span className="text-[var(--text-muted)]">[]</span>;
    }
    return (
      <div className="flex flex-wrap gap-1">
        {value.map((item, index) => (
          <span
            key={index}
            className="rounded-md border border-[var(--border-default)] bg-[var(--surface-panel)] px-1.5 py-0.5 text-[0.75rem] text-[var(--text-primary)]"
          >
            {typeof item === 'object' && item !== null
              ? JSON.stringify(item)
              : String(item ?? '—')}
          </span>
        ))}
      </div>
    );
  }
  return (
    <code className="rounded bg-[var(--surface-panel)] px-1.5 py-0.5 font-mono text-[0.75rem] break-all">
      {JSON.stringify(value)}
    </code>
  );
}

function getWikiLinkDisplay(link: WikiLink): string {
  if (link.alias) {
    return link.alias;
  }
  if (!link.target && link.heading) {
    return `#${link.heading}`;
  }
  return link.heading ? `${link.target} › ${link.heading}` : link.target;
}

export function NoteMetadataHeader({
  note,
  canGoBack,
  onGoBack,
  onSelectNote,
}: NoteMetadataHeaderProps) {
  const frontmatterEntries = Object.entries(note.frontmatter);

  return (
    <header className="mb-6 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <div className="flex min-w-0 items-center gap-2">
          {canGoBack && (
            <button
              type="button"
              onClick={onGoBack}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)]"
            >
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M17 10a.75.75 0 0 1-.75.75H5.612l4.158 3.96a.75.75 0 1 1-1.04 1.08l-5.5-5.25a.75.75 0 0 1 0-1.08l5.5-5.25a.75.75 0 1 1 1.04 1.08L5.612 9.25H16.25A.75.75 0 0 1 17 10Z"
                  clipRule="evenodd"
                />
              </svg>
              Wstecz
            </button>
          )}
          <span className="truncate font-mono text-[0.75rem]">
            {note.relativePath}
          </span>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem]">
          <span>{note.wordCount} słów</span>
          <span>{formatFileSize(note.sizeBytes)}</span>
          <time dateTime={note.modifiedAt}>
            Zmodyfikowano: {formatDate(note.modifiedAt)}
          </time>
        </div>
      </div>

      <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
        {note.title}
      </h1>

      {note.tags.length > 0 && (
        <div
          aria-label="Tagi notatki"
          className="mt-3 flex flex-wrap items-center gap-1.5"
        >
          {note.tags.map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--color-accent)]"
            >
              #{tag}
            </span>
          ))}
        </div>
      )}

      {note.frontmatterError && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warn-fg)]"
        >
          <strong className="font-semibold">
            Ostrzeżenie parsowania YAML frontmatter:{' '}
          </strong>
          {note.frontmatterError}
        </div>
      )}

      {frontmatterEntries.length > 0 && (
        <details
          open
          className="tree-folder mt-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)]"
        >
          <summary className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-xs font-semibold text-[var(--text-secondary)]">
            <span className="flex items-center gap-1.5">
              <svg
                aria-hidden="true"
                className="folder-chevron h-3.5 w-3.5 text-[var(--text-muted)]"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                  clipRule="evenodd"
                />
              </svg>
              Właściwości YAML ({frontmatterEntries.length})
            </span>
          </summary>

          <dl className="divide-y divide-[var(--border-default)] border-t border-[var(--border-default)] px-3.5 py-1 text-xs">
            {frontmatterEntries.map(([key, value]) => (
              <div
                key={key}
                className="grid grid-cols-1 gap-1 py-2 sm:grid-cols-[minmax(120px,180px)_minmax(0,1fr)] sm:items-start sm:gap-3"
              >
                <dt className="font-mono font-medium text-[var(--text-muted)]">
                  {key}
                </dt>
                <dd className="min-w-0 text-[var(--text-primary)]">
                  {renderFrontmatterValue(value)}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}

      {note.wikiLinks.length > 0 && (
        <div className="mt-4 border-t border-[var(--border-default)] pt-3">
          <p className="mb-2 text-[0.75rem] font-medium text-[var(--text-muted)]">
            Linki wewnętrzne [[...]] ({note.wikiLinks.length})
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {note.wikiLinks.map((link) => {
              const display = getWikiLinkDisplay(link);
              if (link.resolvedPath) {
                const targetPath = link.resolvedPath;
                return (
                  <li key={link.raw}>
                    <button
                      type="button"
                      onClick={() => onSelectNote(targetPath)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--color-accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--color-accent)] transition-colors hover:border-[var(--color-accent)]"
                    >
                      <span aria-hidden="true">[[</span>
                      <span>{display}</span>
                      <span aria-hidden="true">]]</span>
                    </button>
                  </li>
                );
              }
              return (
                <li key={link.raw}>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
                    <span aria-hidden="true">
                      {link.isEmbed ? '![[' : '[['}
                    </span>
                    <span>{display}</span>
                    <span aria-hidden="true">]]</span>
                    <span className="text-[0.6875rem]">(brak pliku)</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </header>
  );
}
