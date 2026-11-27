export interface VaultConfigResponse {
  vaultPath: string | null;
  exists: boolean;
}

export interface VaultFileNode {
  type: 'file';
  name: string;
  title: string;
  relativePath: string;
  sizeBytes: number;
  modifiedAt: string;
}

export interface VaultFolderNode {
  type: 'folder';
  name: string;
  relativePath: string;
  noteCount: number;
  children: VaultTreeNode[];
}

export type VaultTreeNode = VaultFolderNode | VaultFileNode;

export interface VaultScanResult {
  vaultPath: string;
  vaultName: string;
  tree: VaultTreeNode[];
  files: VaultFileNode[];
  totalNotes: number;
  totalFolders: number;
  scannedAt: string;
}

export interface VaultSelectFolderResponse {
  canceled: boolean;
  vault: VaultScanResult | null;
}

export type FrontmatterValue =
  | string
  | number
  | boolean
  | null
  | FrontmatterValue[]
  | { [key: string]: FrontmatterValue };

export interface WikiLink {
  raw: string;
  target: string;
  heading: string | null;
  alias: string | null;
  isEmbed: boolean;
  resolvedPath: string | null;
}

export interface VaultReadNoteRequest {
  relativePath: string;
}

export interface VaultNote {
  relativePath: string;
  name: string;
  title: string;
  folder: string;
  content: string;
  frontmatter: Record<string, FrontmatterValue>;
  frontmatterError: string | null;
  tags: string[];
  wikiLinks: WikiLink[];
  wordCount: number;
  sizeBytes: number;
  modifiedAt: string;
}

export type SearchMatchSource = 'title' | 'tag' | 'content';

export interface VaultSearchRequest {
  query: string;
  limit?: number;
}

export interface VaultSearchResult {
  relativePath: string;
  title: string;
  folder: string;
  matchSources: SearchMatchSource[];
  snippet: string | null;
  modifiedAt: string;
}

export interface VaultChangedEvent {
  kind: 'add' | 'change' | 'unlink';
  relativePath: string;
  timestamp: string;
}
