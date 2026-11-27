import type { InboxNoteTemplate } from '../../shared/ipc';
import { formatLocalDateIso } from '../utils/textUtils';
import { stripMarkdownExtension } from '../utils/vaultPathUtils';

export interface RenderInboxTemplateInput {
  template: InboxNoteTemplate;
  title: string;
  body: string;
  tags: string[];
  sourcePaths: string[];
  periodDays?: number;
  createdAtIso: string;
}

const VALID_TEMPLATES = new Set<InboxNoteTemplate>([
  'note',
  'daily-summary',
  'meeting',
  'tasks',
]);

export function parseInboxTemplate(value: unknown): InboxNoteTemplate {
  if (typeof value === 'string' && VALID_TEMPLATES.has(value as InboxNoteTemplate)) {
    return value as InboxNoteTemplate;
  }
  return 'note';
}

export function sanitizeNoteSlug(rawTitle: string): string {
  const cleaned = rawTitle
    .trim()
    .replace(/\.md$/i, '')
    .replace(/[/\\:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\.{2,}/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.]+|[\s.]+$/g, '')
    .slice(0, 96);

  return cleaned.length > 0
    ? cleaned
    : `Notatka-${formatLocalDateIso(new Date())}`;
}

export function getDefaultTagsForTemplate(
  template: InboxNoteTemplate,
): string[] {
  switch (template) {
    case 'daily-summary':
      return ['ai-inbox', 'podsumowanie'];
    case 'meeting':
      return ['ai-inbox', 'spotkanie'];
    case 'tasks':
      return ['ai-inbox', 'zadania'];
    default:
      return ['ai-inbox'];
  }
}

export function normalizeTemplateTags(
  rawTags?: string[],
  defaults: string[] = [],
): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];

  for (const tag of [...defaults, ...(rawTags ?? [])]) {
    const cleaned = tag.trim().replace(/^#+/, '').replace(/\s+/g, '-');
    if (cleaned.length > 0) {
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        ordered.push(cleaned);
      }
    }
  }
  return ordered;
}

export function renderInboxTemplateMarkdown(
  params: RenderInboxTemplateInput,
): string {
  const dateOnly = params.createdAtIso.slice(0, 10);
  const frontmatterLines = [
    '---',
    `title: ${JSON.stringify(params.title)}`,
    `created: ${dateOnly}`,
    `generated_at: ${JSON.stringify(params.createdAtIso)}`,
    'source: notesistant-ai',
    `template: ${params.template}`,
  ];

  if (typeof params.periodDays === 'number') {
    frontmatterLines.push(`period_days: ${params.periodDays}`);
  }

  if (params.tags.length > 0) {
    frontmatterLines.push('tags:');
    for (const tag of params.tags) {
      frontmatterLines.push(`  - ${tag}`);
    }
  }

  frontmatterLines.push('---', '');

  const trimmedBody = params.body.trim();
  const bodyLines: string[] = [`# ${params.title}`, ''];

  if (params.template === 'daily-summary') {
    bodyLines.push(trimmedBody || '## Podsumowanie\n\nBrak dodatkowej treści.');
  } else if (params.template === 'meeting') {
    bodyLines.push(
      '## Uczestnicy',
      '- ',
      '',
      '## Ustalenia i notatki',
      trimmedBody || '- ',
      '',
      '## Zadania do wykonania',
      '- [ ] ',
    );
  } else if (params.template === 'tasks') {
    bodyLines.push(
      '## Priorytety',
      trimmedBody || '- [ ] ',
      '',
      '## Nawyki / Checklista',
      '- [ ] ',
      '',
      '## Refleksja',
      '- ',
    );
  } else {
    bodyLines.push('## Treść', trimmedBody || '_Uzupełnij treść notatki..._');
  }

  if (params.sourcePaths.length > 0) {
    bodyLines.push('', '## Źródła');
    for (const sourcePath of params.sourcePaths) {
      bodyLines.push(`- [[${stripMarkdownExtension(sourcePath)}]]`);
    }
  }

  return `${frontmatterLines.join('\n')}${bodyLines.join('\n')}\n`;
}
