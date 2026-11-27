import { useEffect, useRef } from 'react';
import type { VaultFolderNode, VaultTreeNode } from '../../../shared/ipc';

interface VaultTreeProps {
  nodes: VaultTreeNode[];
  selectedPath: string | null;
  onSelectNote: (relativePath: string) => void;
  depth?: number;
}

interface FolderItemProps {
  folder: VaultFolderNode;
  selectedPath: string | null;
  onSelectNote: (relativePath: string) => void;
  depth: number;
}

function FolderItem({
  folder,
  selectedPath,
  onSelectNote,
  depth,
}: FolderItemProps) {
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const containsSelected =
    selectedPath !== null &&
    selectedPath.startsWith(`${folder.relativePath}/`);

  useEffect(() => {
    if (containsSelected && detailsRef.current && !detailsRef.current.open) {
      detailsRef.current.open = true;
    }
  }, [containsSelected]);

  return (
    <li>
      <details
        ref={detailsRef}
        className="tree-folder"
        open={depth === 0 || containsSelected || undefined}
      >
        <summary className="tree-row text-[var(--text-secondary)]">
          <svg
            aria-hidden="true"
            className="folder-chevron h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fillRule="evenodd"
              d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
              clipRule="evenodd"
            />
          </svg>
          <svg
            aria-hidden="true"
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
          </svg>
          <span className="tree-label font-medium text-[var(--text-primary)]">
            {folder.name}
          </span>
          <span className="shrink-0 rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[0.6875rem] tabular-nums text-[var(--text-muted)]">
            {folder.noteCount}
          </span>
        </summary>

        <div className="ms-3 border-s border-[var(--border-default)] ps-1.5">
          <VaultTree
            nodes={folder.children}
            selectedPath={selectedPath}
            onSelectNote={onSelectNote}
            depth={depth + 1}
          />
        </div>
      </details>
    </li>
  );
}

export function VaultTree({
  nodes,
  selectedPath,
  onSelectNote,
  depth = 0,
}: VaultTreeProps) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((node) => {
        if (node.type === 'folder') {
          return (
            <FolderItem
              key={node.relativePath}
              folder={node}
              selectedPath={selectedPath}
              onSelectNote={onSelectNote}
              depth={depth}
            />
          );
        }

        const isSelected = node.relativePath === selectedPath;

        return (
          <li key={node.relativePath}>
            <button
              type="button"
              onClick={() => onSelectNote(node.relativePath)}
              aria-current={isSelected ? 'page' : undefined}
              className="tree-row text-[var(--text-secondary)]"
            >
              <svg
                aria-hidden="true"
                className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
                <polyline points="14 2 14 8 20 8" />
              </svg>
              <span className="tree-label">{node.title}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
