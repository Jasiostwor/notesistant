export type InboxNoteTemplate =
  | 'note'
  | 'daily-summary'
  | 'meeting'
  | 'tasks';

export interface CreateInboxNoteRequest {
  template: InboxNoteTemplate;
  title: string;
  body?: string;
  tags?: string[];
  sourcePaths?: string[];
  periodDays?: number;
}

export interface CreateInboxNoteResponse {
  relativePath: string;
  title: string;
  createdAt: string;
  bytesWritten: number;
}

export interface SummarizeRecentDaysRequest {
  days: number;
  saveToInbox: boolean;
}

export interface DailySummarySource {
  relativePath: string;
  title: string;
  noteDate: string;
  dateOrigin: 'filename' | 'frontmatter' | 'modified';
}

export interface SummarizeRecentDaysResponse {
  periodDays: number;
  dateFrom: string;
  dateTo: string;
  suggestedTitle: string;
  summaryBody: string;
  sources: DailySummarySource[];
  savedNote: CreateInboxNoteResponse | null;
}

export interface DesktopConfig {
  globalShortcut: string;
  minimizeToTray: boolean;
}

export interface DesktopStatus extends DesktopConfig {
  shortcutRegistered: boolean;
  shortcutError: string | null;
  trayActive: boolean;
}

export type DesktopQuickActionType = 'focus-chat' | 'open-summary';

export interface DesktopQuickActionEvent {
  action: DesktopQuickActionType;
}
