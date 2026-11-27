import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatContextMode,
  ChatContextSource,
  ChatHistoryMessage,
  CreateInboxNoteResponse,
  LlmConfig,
  VaultNote,
  VaultScanResult,
} from '../../../shared/ipc';
import type { AssistantActionProposal } from '../utils/actionProposal';

export interface ProposalExecutionState {
  status: 'pending' | 'running' | 'approved' | 'rejected' | 'error';
  createdPath?: string;
  error?: string;
}

export interface ChatUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatContextSource[];
  status?: 'streaming' | 'done' | 'aborted' | 'error';
  error?: string;
}

interface UseChatStreamOptions {
  llmConfig: LlmConfig;
  vault: VaultScanResult | null;
  activeNote: VaultNote | null;
  contextMode: ChatContextMode;
  searchQuery: string;
  onInboxNoteCreated: (created: CreateInboxNoteResponse) => Promise<void>;
}

export function useChatStream({
  llmConfig,
  vault,
  activeNote,
  contextMode,
  searchQuery,
  onInboxNoteCreated,
}: UseChatStreamOptions) {
  const [messages, setMessages] = useState<ChatUiMessage[]>([]);
  const [activeRequestId, setActiveRequestId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [proposalStates, setProposalStates] = useState<
    Record<string, ProposalExecutionState>
  >({});

  const activeRequestIdRef = useRef<string | null>(null);
  const isLlmConfigured =
    llmConfig.baseUrl.trim().length > 0 && llmConfig.model.trim().length > 0;
  const isStreaming = activeRequestId !== null;

  useEffect(() => {
    activeRequestIdRef.current = activeRequestId;
  }, [activeRequestId]);

  useEffect(() => {
    if (typeof window.api?.llm?.onChatStream !== 'function') {
      return;
    }

    return window.api.llm.onChatStream((event) => {
      if (event.type === 'delta') {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === event.requestId
              ? { ...msg, content: msg.content + event.content }
              : msg,
          ),
        );
      } else if (event.type === 'done') {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === event.requestId
              ? { ...msg, status: event.aborted ? 'aborted' : 'done' }
              : msg,
          ),
        );
        if (activeRequestIdRef.current === event.requestId) {
          setActiveRequestId(null);
        }
      } else if (event.type === 'error') {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === event.requestId
              ? { ...msg, status: 'error', error: event.error }
              : msg,
          ),
        );
        if (activeRequestIdRef.current === event.requestId) {
          setActiveRequestId(null);
        }
      }
    });
  }, []);

  const sendQuestion = useCallback(
    async (rawQuestion: string): Promise<boolean> => {
      const trimmedQuestion = rawQuestion.trim();
      if (!trimmedQuestion || isStreaming) {
        return false;
      }

      setSubmitError(null);

      if (!isLlmConfigured) {
        setSubmitError(
          'Najpierw skonfiguruj adres lokalnego serwera LLM i wybierz model w ustawieniach.',
        );
        return false;
      }
      if (!vault) {
        setSubmitError(
          'Najpierw wybierz katalog Obsidian Vault, aby asystent miał dostęp do notatek.',
        );
        return false;
      }
      if (contextMode === 'active-note' && !activeNote) {
        setSubmitError(
          'Otwórz notatkę w środkowym panelu lub przełącz kontekst na „RAG (Auto)”.',
        );
        return false;
      }

      const requestId =
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const history: ChatHistoryMessage[] = messages
        .filter(
          (msg) =>
            (msg.role === 'user' ||
              (msg.role === 'assistant' &&
                (msg.status === 'done' || msg.status === 'aborted'))) &&
            msg.content.trim().length > 0,
        )
        .slice(-8)
        .map((msg) => ({ role: msg.role, content: msg.content }));

      const userMessage: ChatUiMessage = {
        id: `user-${requestId}`,
        role: 'user',
        content: trimmedQuestion,
      };
      const assistantMessage: ChatUiMessage = {
        id: requestId,
        role: 'assistant',
        content: '',
        sources: [],
        status: 'streaming',
      };

      setActiveRequestId(requestId);
      setMessages((prev) => [...prev, userMessage, assistantMessage]);

      try {
        const started = await window.api.llm.chatStart({
          requestId,
          question: trimmedQuestion,
          history,
          contextMode,
          activeNotePath: activeNote?.relativePath ?? null,
          searchQuery:
            contextMode === 'vault-search' && searchQuery.trim().length > 0
              ? searchQuery.trim()
              : undefined,
        });

        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === requestId ? { ...msg, sources: started.sources } : msg,
          ),
        );
      } catch (error) {
        const errorText =
          error instanceof Error
            ? error.message
            : 'Nie udało się rozpocząć rozmowy z lokalnym modelem.';
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === requestId
              ? { ...msg, status: 'error', error: errorText }
              : msg,
          ),
        );
        setActiveRequestId(null);
      }

      return true;
    },
    [
      activeNote,
      contextMode,
      isLlmConfigured,
      isStreaming,
      messages,
      searchQuery,
      vault,
    ],
  );

  const abortStream = useCallback(async () => {
    if (!activeRequestId) {
      return;
    }
    try {
      await window.api.llm.chatAbort({ requestId: activeRequestId });
    } catch {
      setActiveRequestId(null);
    }
  }, [activeRequestId]);

  const clearChat = useCallback(() => {
    if (isStreaming) {
      void abortStream();
    }
    setMessages([]);
    setProposalStates({});
    setSubmitError(null);
  }, [abortStream, isStreaming]);

  const approveProposal = useCallback(
    async (
      messageId: string,
      proposal: AssistantActionProposal,
      sources?: ChatContextSource[],
    ) => {
      setProposalStates((prev) => ({
        ...prev,
        [messageId]: { status: 'running' },
      }));

      try {
        if (proposal.tool === 'create_inbox_note') {
          const created = await window.api.assistant.createInboxNote({
            template: proposal.template,
            title: proposal.title,
            body: proposal.body,
            tags: proposal.tags,
            sourcePaths: sources?.map((s) => s.relativePath),
          });
          setProposalStates((prev) => ({
            ...prev,
            [messageId]: {
              status: 'approved',
              createdPath: created.relativePath,
            },
          }));
          await onInboxNoteCreated(created);
        } else {
          const summary = await window.api.assistant.summarizeRecentDays({
            days: proposal.days,
            saveToInbox: true,
          });
          if (summary.savedNote) {
            setProposalStates((prev) => ({
              ...prev,
              [messageId]: {
                status: 'approved',
                createdPath: summary.savedNote?.relativePath,
              },
            }));
            await onInboxNoteCreated(summary.savedNote);
          }
        }
      } catch (error) {
        setProposalStates((prev) => ({
          ...prev,
          [messageId]: {
            status: 'error',
            error:
              error instanceof Error
                ? error.message
                : 'Nie udało się wykonać akcji w AI-Inbox/.',
          },
        }));
      }
    },
    [onInboxNoteCreated],
  );

  const rejectProposal = useCallback((messageId: string) => {
    setProposalStates((prev) => ({
      ...prev,
      [messageId]: { status: 'rejected' },
    }));
  }, []);

  return {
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
  };
}
