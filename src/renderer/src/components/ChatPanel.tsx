import { useEffect, useRef, useState } from 'react';
import type {
  ChatContextMode,
  CreateInboxNoteResponse,
  IndexStatus,
  LlmConfig,
  VaultNote,
  VaultScanResult,
} from '../../../shared/ipc';
import { useChatStream } from '../hooks/useChatStream';
import type { AssistantActionTab } from './AssistantActionsModal';
import { ChatComposer } from './chat/ChatComposer';
import { ChatContextBar } from './chat/ChatContextBar';
import { ChatMessageItem } from './chat/ChatMessageItem';

interface ChatPanelProps {
  llmConfig: LlmConfig;
  vault: VaultScanResult | null;
  activeNote: VaultNote | null;
  indexStatus: IndexStatus;
  focusInputSignal: number;
  onOpenSettings: () => void;
  onOpenActions: (tab: AssistantActionTab) => void;
  onSelectNote: (relativePath: string) => void;
  onInboxNoteCreated: (created: CreateInboxNoteResponse) => Promise<void>;
}

export function ChatPanel({
  llmConfig,
  vault,
  activeNote,
  indexStatus,
  focusInputSignal,
  onOpenSettings,
  onOpenActions,
  onSelectNote,
  onInboxNoteCreated,
}: ChatPanelProps) {
  const [question, setQuestion] = useState('');
  const [contextMode, setContextMode] = useState<ChatContextMode>('rag');
  const [searchQuery, setSearchQuery] = useState('');

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const questionInputRef = useRef<HTMLTextAreaElement>(null);

  const {
    messages,
    isLlmConfigured,
    isStreaming,
    submitError,
    setSubmitError,
    proposalStates,
    sendQuestion,
    abortStream,
    clearChat,
    approveProposal,
    rejectProposal,
  } = useChatStream({
    llmConfig,
    vault,
    activeNote,
    contextMode,
    searchQuery,
    onInboxNoteCreated,
  });

  useEffect(() => {
    if (focusInputSignal > 0) {
      questionInputRef.current?.focus();
    }
  }, [focusInputSignal]);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  const handleSend = async () => {
    const sent = await sendQuestion(question);
    if (sent) {
      setQuestion('');
    }
  };

  return (
    <aside
      className="app-chat flex flex-col"
      aria-label="Czat z lokalnym asystentem AI"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <svg
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-[var(--color-accent)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <h2 className="tree-label text-sm font-semibold tracking-tight text-[var(--text-primary)]">
            Asystent AI
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={clearChat}
              className="cursor-pointer rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-1 text-[0.6875rem] font-medium text-[var(--text-secondary)] hover:border-[var(--color-accent)] hover:text-[var(--text-primary)]"
            >
              Wyczyść
            </button>
          )}
          <button
            type="button"
            onClick={onOpenSettings}
            className="max-w-[140px] cursor-pointer truncate rounded-md border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-1 text-[0.6875rem] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)]"
          >
            {isLlmConfigured ? llmConfig.model : 'Skonfiguruj LLM'}
          </button>
        </div>
      </div>

      {/* Safe AI-Inbox Life Assistant quick actions bar */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] px-3 py-2">
        <button
          type="button"
          onClick={() => onOpenActions('summary')}
          disabled={!vault}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-1.5 text-[0.75rem] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Podsumuj N dni
        </button>
        <button
          type="button"
          onClick={() => onOpenActions('template')}
          disabled={!vault}
          className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--surface-subtle)] px-2 py-1.5 text-[0.75rem] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Notatka AI-Inbox
        </button>
      </div>

      <ChatContextBar
        contextMode={contextMode}
        searchQuery={searchQuery}
        activeNote={activeNote}
        indexStatus={indexStatus}
        onChangeMode={(mode) => {
          setContextMode(mode);
          setSubmitError(null);
        }}
        onChangeSearchQuery={setSearchQuery}
      />

      <div
        ref={scrollContainerRef}
        className="pane-scroll flex-1 space-y-3 p-3.5"
        aria-live="off"
      >
        {!isLlmConfigured && (
          <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3.5 text-xs text-[var(--status-warn-fg)]">
            <p className="font-semibold">Lokalny LLM nie jest skonfigurowany</p>
            <p className="mt-1 leading-relaxed">
              Podaj adres serwera (np. Ollama lub LM Studio) i wybierz lokalny
              model w ustawieniach. Dane nigdy nie opuszczają Twojego komputera.
            </p>
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-2.5 cursor-pointer rounded-lg border border-[var(--status-warn-border)] bg-[var(--surface-panel)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--color-accent)]"
            >
              Otwórz Ustawienia LLM
            </button>
          </div>
        )}

        {messages.length === 0 ? (
          <article className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] p-4">
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Lokalny Asystent Bazy Wiedzy (RAG + AI-Inbox)
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              Zadawaj pytania przekrojowe po całym Vaulcie, generuj podsumowania
              ostatnich dni albo twórz nowe notatki z szablonu wyłącznie w{' '}
              <code className="font-mono">AI-Inbox/</code>.
            </p>
          </article>
        ) : (
          messages.map((message) => (
            <ChatMessageItem
              key={message.id}
              message={message}
              modelName={llmConfig.model}
              proposalState={
                proposalStates[message.id] ?? { status: 'pending' }
              }
              onSelectNote={onSelectNote}
              onApproveProposal={approveProposal}
              onRejectProposal={rejectProposal}
            />
          ))
        )}
      </div>

      <ChatComposer
        inputRef={questionInputRef}
        question={question}
        isStreaming={isStreaming}
        submitError={submitError}
        onChangeQuestion={(value) => {
          setQuestion(value);
          if (submitError) {
            setSubmitError(null);
          }
        }}
        onSubmit={handleSend}
        onAbort={abortStream}
      />
    </aside>
  );
}
