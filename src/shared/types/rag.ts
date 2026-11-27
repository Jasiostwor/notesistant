import type { FrontmatterValue } from './vault';

export type IndexState = 'idle' | 'indexing' | 'ready' | 'error';

export interface IndexStatus {
  state: IndexState;
  vaultPath: string | null;
  totalNotes: number;
  totalChunks: number;
  embeddedChunks: number;
  embeddingModel: string | null;
  watcherActive: boolean;
  progressCurrent: number;
  progressTotal: number;
  lastIndexedAt: string | null;
  error: string | null;
}

export interface IndexRebuildRequest {
  force?: boolean;
}

export interface IndexSearchRequest {
  query: string;
  topK?: number;
}

export interface RagChunkMatch {
  chunkId: number;
  relativePath: string;
  title: string;
  heading: string;
  content: string;
  frontmatter: Record<string, FrontmatterValue>;
  tags: string[];
  score: number;
  matchType: 'fts5' | 'vector' | 'hybrid';
}
