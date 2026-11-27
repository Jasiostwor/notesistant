import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {
  ChatContextSource,
  ContextSourceMatchType,
} from '../../../../shared/ipc';
import type {
  ChatUiMessage,
  ProposalExecutionState,
} from '../../hooks/useChatStream';
import {
  parseAssistantActionProposal,
  type AssistantActionProposal,
} from '../../utils/actionProposal';

interface ChatMessageItemProps {
  message: ChatUiMessage;
  modelName: string;
  proposalState: ProposalExecutionState;
  onSelectNote: (relativePath: string) => void;
  onApproveProposal: (
    messageId: string,
    proposal: AssistantActionProposal,
    sources?: ChatContextSource[],
  ) => Promise<void>;
  onRejectProposal: (messageId: string) => void;
}

const MATCH_TYPE_LABELS: Record<ContextSourceMatchType, string> = {
  hybrid: 'Hybrid',
  vector: 'Wektor',
  fts5: 'FTS5',
  direct: 'Plik',
};

export function ChatMessageItem({
  message,
  modelName,
  proposalState,
  onSelectNote,
  onApproveProposal,
  onRejectProposal,
}: ChatMessageItemProps) {
  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[90%] rounded-2xl rounded-ee-sm bg-[var(--color-accent)] px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap text-[var(--color-accent-text)]">
          {message.content}
        </div>
      </div>
    );
  }

  const parsedAction =
    message.status === 'done'
      ? parseAssistantActionProposal(message.content)
      : { displayText: message.content, proposal: null };

  return (
    <article className="rounded-2xl rounded-es-sm border border-[var(--border-default)] bg-[var(--surface-subtle)] p-3.5">
      <div className="mb-1.5 flex items-center justify-between gap-2 text-[0.6875rem] text-[var(--text-muted)]">
        <span className="font-semibold text-[var(--text-secondary)]">
          Asystent · {modelName || 'LLM'}
        </span>
        {message.status === 'streaming' && (
          <span role="status" className="font-medium text-[var(--color-accent)]">
            Generowanie...
          </span>
        )}
        {message.status === 'aborted' && (
          <span className="font-medium text-[var(--text-muted)]">
            Zatrzymano
          </span>
        )}
      </div>

      {parsedAction.displayText.length > 0 ? (
        <div className="chat-prose">
          <Markdown
            remarkPlugins={[remarkGfm]}
            components={{
              a: ({ href, children }) => (
                <a
                  href={href}
                  rel="noopener noreferrer"
                  onClick={(event) => event.preventDefault()}
                  className="underline"
                >
                  {children}
                </a>
              ),
            }}
          >
            {parsedAction.displayText}
          </Markdown>
        </div>
      ) : message.status === 'streaming' ? (
        <p className="text-xs italic text-[var(--text-muted)]">
          Oczekiwanie na pierwsze tokeny z lokalnego modelu...
        </p>
      ) : null}

      {parsedAction.proposal && (
        <div className="mt-3 rounded-xl border border-[var(--color-accent)] bg-[var(--surface-panel)] p-3 text-xs">
          <p className="font-semibold text-[var(--text-primary)]">
            {parsedAction.proposal.tool === 'create_inbox_note'
              ? `Propozycja zapisu w AI-Inbox/: „${parsedAction.proposal.title}”`
              : `Propozycja podsumowania ostatnich ${parsedAction.proposal.days} dni`}
          </p>
          <p className="mt-1 text-[0.75rem] text-[var(--text-secondary)]">
            Wymaga zatwierdzenia — zapis utworzy wyłącznie nowy plik w{' '}
            <code className="font-mono">AI-Inbox/</code>.
          </p>

          {proposalState.status === 'approved' && proposalState.createdPath ? (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span
                role="status"
                className="rounded-md bg-[var(--status-ok-bg)] px-2 py-0.5 text-[0.75rem] font-medium text-[var(--status-ok-fg)]"
              >
                Zapisano: {proposalState.createdPath}
              </span>
              <button
                type="button"
                onClick={() => onSelectNote(proposalState.createdPath as string)}
                className="cursor-pointer text-[0.75rem] font-semibold text-[var(--color-accent)] underline"
              >
                Otwórz notatkę
              </button>
            </div>
          ) : proposalState.status === 'rejected' ? (
            <p className="mt-2 text-[0.75rem] text-[var(--text-muted)]">
              Propozycja akcji została odrzucona.
            </p>
          ) : (
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={proposalState.status === 'running'}
                onClick={() =>
                  void onApproveProposal(
                    message.id,
                    parsedAction.proposal as AssistantActionProposal,
                    message.sources,
                  )
                }
                className="btn-primary cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium disabled:cursor-wait disabled:opacity-60"
              >
                {proposalState.status === 'running'
                  ? 'Wykonywanie...'
                  : 'Zatwierdź i zapisz w AI-Inbox/'}
              </button>
              <button
                type="button"
                disabled={proposalState.status === 'running'}
                onClick={() => onRejectProposal(message.id)}
                className="cursor-pointer rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)]"
              >
                Odrzuć
              </button>
            </div>
          )}

          {proposalState.status === 'error' && proposalState.error && (
            <p
              role="alert"
              className="mt-2 text-[0.75rem] text-[var(--status-err-fg)]"
            >
              {proposalState.error}
            </p>
          )}
        </div>
      )}

      {message.status === 'error' && message.error && (
        <div
          role="alert"
          className="mt-2 rounded-lg border border-[var(--status-err-border)] bg-[var(--status-err-bg)] px-3 py-2 text-xs text-[var(--status-err-fg)]"
        >
          {message.error}
        </div>
      )}

      {message.sources && message.sources.length > 0 && (
        <div className="mt-3 border-t border-[var(--border-default)] pt-2">
          <p className="mb-1.5 text-[0.6875rem] font-medium text-[var(--text-muted)]">
            Dostarczone źródła ({message.sources.length}):
          </p>
          <ul className="flex flex-wrap gap-1">
            {message.sources.map((source, index) => (
              <li
                key={`${source.relativePath}-${source.heading ?? ''}-${index}`}
              >
                <button
                  type="button"
                  onClick={() => onSelectNote(source.relativePath)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[var(--border-default)] bg-[var(--surface-panel)] px-2 py-0.5 text-[0.6875rem] text-[var(--color-accent)] transition-colors hover:border-[var(--color-accent)]"
                >
                  <span className="font-mono">{source.relativePath}</span>
                  {source.heading && (
                    <span className="text-[var(--text-secondary)]">
                      § {source.heading}
                    </span>
                  )}
                  {source.matchType && source.matchType !== 'direct' && (
                    <span className="rounded bg-[var(--surface-subtle)] px-1 text-[0.625rem] font-semibold text-[var(--text-muted)]">
                      {MATCH_TYPE_LABELS[source.matchType]}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}
