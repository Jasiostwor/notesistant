interface MdastNode {
  type: string;
  value?: string;
  url?: string;
  children?: MdastNode[];
}

const SKIPPED_PARENT_TYPES = new Set([
  'code',
  'inlineCode',
  'link',
  'linkReference',
  'definition',
  'html',
]);

const WIKILINK_REGEX = /(!)?\[\[([^[\]\n]+)\]\]/g;

function formatWikiLinkLabel(inner: string): string {
  const pipeIndex = inner.indexOf('|');
  if (pipeIndex >= 0) {
    const alias = inner.slice(pipeIndex + 1).trim();
    if (alias.length > 0) {
      return alias;
    }
  }
  const targetAndAnchor =
    pipeIndex >= 0 ? inner.slice(0, pipeIndex).trim() : inner.trim();
  const hashIndex = targetAndAnchor.indexOf('#');
  if (hashIndex === 0) {
    return targetAndAnchor.slice(1).trim() || targetAndAnchor;
  }
  if (hashIndex > 0) {
    const target = targetAndAnchor.slice(0, hashIndex).trim();
    const heading = targetAndAnchor.slice(hashIndex + 1).trim();
    return heading ? `${target} › ${heading}` : target;
  }
  return targetAndAnchor;
}

function splitTextNodeWithWikiLinks(text: string): MdastNode[] | null {
  WIKILINK_REGEX.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const parts: MdastNode[] = [];

  while ((match = WIKILINK_REGEX.exec(text)) !== null) {
    const raw = match[0];
    const isEmbed = Boolean(match[1]);
    const inner = (match[2] ?? '').trim();

    if (inner.length === 0) {
      continue;
    }

    if (match.index > lastIndex) {
      parts.push({
        type: 'text',
        value: text.slice(lastIndex, match.index),
      });
    }

    const scheme = isEmbed ? 'wikilink-embed:' : 'wikilink:';
    const label = formatWikiLinkLabel(inner);

    parts.push({
      type: 'link',
      url: `${scheme}${encodeURIComponent(raw)}`,
      children: [{ type: 'text', value: label }],
    });

    lastIndex = match.index + raw.length;
  }

  if (parts.length === 0) {
    return null;
  }

  if (lastIndex < text.length) {
    parts.push({
      type: 'text',
      value: text.slice(lastIndex),
    });
  }

  return parts;
}

function transformNode(node: MdastNode): void {
  if (SKIPPED_PARENT_TYPES.has(node.type) || !Array.isArray(node.children)) {
    return;
  }

  const nextChildren: MdastNode[] = [];
  let changed = false;

  for (const child of node.children) {
    if (child.type === 'text' && typeof child.value === 'string') {
      const replaced = splitTextNodeWithWikiLinks(child.value);
      if (replaced) {
        nextChildren.push(...replaced);
        changed = true;
        continue;
      }
    } else {
      transformNode(child);
    }
    nextChildren.push(child);
  }

  if (changed) {
    node.children = nextChildren;
  }
}

/**
 * Lightweight remark plugin turning Obsidian [[Target|Alias]] and ![[Embed]]
 * tokens in prose into safe internal link AST nodes without raw HTML injection.
 */
export function remarkWikilinks() {
  return (tree: MdastNode): void => {
    transformNode(tree);
  };
}
