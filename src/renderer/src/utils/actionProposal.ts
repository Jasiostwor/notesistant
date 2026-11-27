import type { InboxNoteTemplate } from '../../../shared/ipc';

export type AssistantActionProposal =
  | {
      tool: 'create_inbox_note';
      template: InboxNoteTemplate;
      title: string;
      body: string;
      tags: string[];
    }
  | {
      tool: 'summarize_recent_days';
      days: number;
    };

export interface ParsedAssistantMessage {
  displayText: string;
  proposal: AssistantActionProposal | null;
}

const ACTION_BLOCK_REGEX =
  /```notesistant-action\s*\n([\s\S]*?)\n```/i;

function parseTemplate(value: unknown): InboxNoteTemplate {
  if (
    value === 'note' ||
    value === 'daily-summary' ||
    value === 'meeting' ||
    value === 'tasks'
  ) {
    return value;
  }
  return 'note';
}

/**
 * Extracts an optional structured tool proposal from a completed LLM message.
 * Proposals are never executed automatically — they are shown for explicit user approval.
 */
export function parseAssistantActionProposal(
  rawContent: string,
): ParsedAssistantMessage {
  const match = ACTION_BLOCK_REGEX.exec(rawContent);
  if (!match) {
    return { displayText: rawContent, proposal: null };
  }

  const jsonStr = (match[1] ?? '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    return { displayText: rawContent, proposal: null };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { displayText: rawContent, proposal: null };
  }

  const record = parsed as Record<string, unknown>;
  const tool = record['tool'];

  let proposal: AssistantActionProposal | null = null;

  if (
    tool === 'create_inbox_note' &&
    typeof record['title'] === 'string' &&
    record['title'].trim().length > 0
  ) {
    proposal = {
      tool: 'create_inbox_note',
      template: parseTemplate(record['template']),
      title: record['title'].trim(),
      body: typeof record['body'] === 'string' ? record['body'] : '',
      tags: Array.isArray(record['tags'])
        ? record['tags'].filter((t): t is string => typeof t === 'string')
        : [],
    };
  } else if (tool === 'summarize_recent_days') {
    const rawDays = Number(record['days']);
    const days = Number.isFinite(rawDays)
      ? Math.min(90, Math.max(1, Math.floor(rawDays)))
      : 7;
    proposal = {
      tool: 'summarize_recent_days',
      days,
    };
  }

  if (!proposal) {
    return { displayText: rawContent, proposal: null };
  }

  const displayText = rawContent.replace(match[0], '').trim();
  return { displayText, proposal };
}
