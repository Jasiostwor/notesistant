import { useMemo } from 'react';
import Markdown, {
  defaultUrlTransform,
  type Components,
} from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { VaultNote, VaultScanResult, WikiLink } from '../../../shared/ipc';
import { remarkWikilinks } from '../utils/remarkWikilinks';
import { NoteMetadataHeader } from './NoteMetadataHeader';

interface NotePreviewPanelProps {
  vault: VaultScanResult | null;
  note: VaultNote | null;
  isLoadingNote: boolean;
  noteError: string | null;
  isScanning: boolean;
  canGoBack: boolean;
  onGoBack: () => void;
  onSelectFolder: () => Promise<void>;
  onSelectNote: (relativePath: string) => void;
}

const WIKILINK_PREFIX = 'wikilink:';
const WIKILINK_EMBED_PREFIX = 'wikilink-embed:';

function customUrlTransform(url: string): string {
  if (
    url.startsWith(WIKILINK_PREFIX) ||
    url.startsWith(WIKILINK_EMBED_PREFIX)
  ) {
    return url;
  }
  return defaultUrlTransform(url);
}

export function NotePreviewPanel({
  vault,
  note,
  isLoadingNote,
  noteError,
  isScanning,
  canGoBack,
  onGoBack,
  onSelectFolder,
  onSelectNote,
}: NotePreviewPanelProps) {
  const wikiLinksByRaw = useMemo(() => {
    const map = new Map<string, WikiLink>();
    if (note) {
      for (const link of note.wikiLinks) {
        map.set(link.raw, link);
      }
    }
    return map;
  }, [note]);

  const markdownComponents = useMemo<Components>(
    () => ({
      // Shift Markdown h1 -> h2 so the page retains a single <h1> in NoteMetadataHeader
      h1: ({ children }) => <h2>{children}</h2>,
      a: ({ href, children }) => {
        if (
          href &&
          (href.startsWith(WIKILINK_PREFIX) ||
            href.startsWith(WIKILINK_EMBED_PREFIX))
        ) {
          const isEmbed = href.startsWith(WIKILINK_EMBED_PREFIX);
          const encodedRaw = href.slice(
            isEmbed ? WIKILINK_EMBED_PREFIX.length : WIKILINK_PREFIX.length,
          );
          let raw = '';
          try {
            raw = decodeURIComponent(encodedRaw);
          } catch {
            raw = encodedRaw;
          }

          const wikiLink = wikiLinksByRaw.get(raw);
          if (wikiLink?.resolvedPath) {
            const targetPath = wikiLink.resolvedPath;
            return (
              <button
                type="button"
                onClick={() => onSelectNote(targetPath)}
                className="wikilink-btn"
              >
                {children}
              </button>
            );
          }

          return (
            <span
              className="wikilink-unresolved"
              aria-label={`Nierozwiązany link wewnętrzny: ${raw}`}
            >
              {isEmbed ? '📎 ' : ''}
              {children}
            </span>
          );
        }

        return (
          <a
            href={href}
            rel="noopener noreferrer"
            onClick={(event) => {
              // Keep navigation strictly sandboxed inside the desktop viewer.
              if (href && !href.startsWith('#')) {
                event.preventDefault();
              }
            }}
            className="md-external-link"
          >
            {children}
          </a>
        );
      },
      table: ({ children }) => (
        <div
          tabIndex={0}
          role="region"
          aria-label="Tabela Markdown"
          className="md-table-wrapper"
        >
          <table>{children}</table>
        </div>
      ),
      pre: ({ children }) => (
        <pre role="region" aria-label="Blok kodu" tabIndex={0}>
          {children}
        </pre>
      ),
      input: ({ type, checked }) => {
        if (type === 'checkbox') {
          return (
            <input
              type="checkbox"
              checked={Boolean(checked)}
              disabled
              readOnly
              aria-label={checked ? 'Zadanie ukończone' : 'Zadanie nieukończone'}
            />
          );
        }
        return <input type={type} disabled readOnly />;
      },
    }),
    [onSelectNote, wikiLinksByRaw],
  );

  if (isLoadingNote) {
    return (
      <main className="app-preview pane-scroll">
        <div className="mx-auto max-w-3xl p-6">
          <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-6">
            <h1 className="text-lg font-semibold text-[var(--text-primary)]">
              Wczytywanie notatki...
            </h1>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Odczyt pliku Markdown i parsowanie metadanych YAML.
            </p>
          </div>
        </div>
      </main>
    );
  }

  if (noteError) {
    return (
      <main className="app-preview pane-scroll">
        <div className="mx-auto max-w-3xl p-6">
          <div
            role="alert"
            className="rounded-2xl border border-[var(--status-err-border)] bg-[var(--status-err-bg)] p-6 text-[var(--status-err-fg)]"
          >
            <h1 className="text-lg font-semibold">
              Nie udało się otworzyć notatki
            </h1>
            <p className="mt-2 text-sm leading-relaxed">{noteError}</p>
          </div>
        </div>
      </main>
    );
  }

  if (note) {
    return (
      <main className="app-preview pane-scroll">
        <article className="mx-auto max-w-4xl p-6">
          <NoteMetadataHeader
            note={note}
            canGoBack={canGoBack}
            onGoBack={onGoBack}
            onSelectNote={onSelectNote}
          />

          <section
            aria-label="Treść notatki"
            className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-6 sm:p-8"
          >
            {note.content.trim().length === 0 ? (
              <p className="text-sm italic text-[var(--text-muted)]">
                Ta notatka nie zawiera jeszcze treści Markdown.
              </p>
            ) : (
              <div className="markdown-prose">
                <Markdown
                  remarkPlugins={[remarkGfm, remarkWikilinks]}
                  urlTransform={customUrlTransform}
                  components={markdownComponents}
                >
                  {note.content}
                </Markdown>
              </div>
            )}
          </section>
        </article>
      </main>
    );
  }

  return (
    <main className="app-preview pane-scroll">
      <div className="mx-auto max-w-3xl space-y-6 p-6">
        <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--color-accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-accent)]">
              Etap 2 · Moduł Vault
            </span>
            <span className="text-xs text-[var(--text-muted)]">
              Tryb bezpiecznego odczytu (READ-ONLY)
            </span>
          </div>

          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[var(--text-primary)] [text-wrap:balance]">
            {vault
              ? `Vault „${vault.vaultName}” gotowy do przeglądania`
              : 'Podłącz swój lokalny Obsidian Vault'}
          </h1>

          {vault ? (
            <>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Wybierz dowolną notatkę z drzewa plików po lewej stronie albo
                użyj wyszukiwarki po tytułach, tagach i treści.
              </p>

              <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
                  <dt className="text-xs text-[var(--text-muted)]">
                    Notatki .md
                  </dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {vault.totalNotes}
                  </dd>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
                  <dt className="text-xs text-[var(--text-muted)]">Foldery</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums text-[var(--text-primary)]">
                    {vault.totalFolders}
                  </dd>
                </div>
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
                  <dt className="text-xs text-[var(--text-muted)]">
                    Tryb dostępu
                  </dt>
                  <dd className="mt-1 font-mono text-sm font-semibold text-[var(--text-primary)]">
                    READ-ONLY
                  </dd>
                </div>
              </dl>

              <p className="mt-4 break-all font-mono text-xs text-[var(--text-muted)]">
                Ścieżka: {vault.vaultPath}
              </p>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Wskaż katalog ze swoimi plikami Markdown (Obsidian Vault).
                Aplikacja zapisze wybraną ścieżkę w lokalnej konfiguracji,
                przeskanuje pliki z pominięciem folderów systemowych (
                <code className="font-mono text-xs">.obsidian</code>,{' '}
                <code className="font-mono text-xs">.git</code>,{' '}
                <code className="font-mono text-xs">.trash</code>) i umożliwi
                przeglądanie notatek wraz z YAML frontmatter oraz linkami{' '}
                <code className="font-mono text-xs">[[...]]</code>.
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => void onSelectFolder()}
                  disabled={isScanning}
                  className="btn-primary inline-flex cursor-pointer items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium disabled:cursor-wait disabled:opacity-60"
                >
                  <svg
                    aria-hidden="true"
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  </svg>
                  {isScanning
                    ? 'Skanowanie folderu...'
                    : 'Wybierz folder Obsidian Vault'}
                </button>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
