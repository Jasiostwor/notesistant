import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { basename, posix, resolve } from 'node:path';
import { dialog, type BrowserWindow } from 'electron';
import type {
  SearchMatchSource,
  VaultConfigResponse,
  VaultFileNode,
  VaultFolderNode,
  VaultNote,
  VaultScanResult,
  VaultSearchResult,
  VaultSelectFolderResponse,
  VaultTreeNode,
} from '../../shared/ipc';
import {
  countWords,
  extractTags,
  extractWikiLinks,
  parseFrontmatterSafe,
} from '../utils/markdownParser';
import {
  compareNamesPl,
  extractSnippet,
  foldPolishText,
} from '../utils/textUtils';
import {
  isAccessibleDirectory,
  isIgnoredEntryName,
  isMarkdownFile,
  isPathWithinRoot,
  stripMarkdownExtension,
} from '../utils/vaultPathUtils';
import { readAppConfig, updateAppConfig } from './configService';

const MAX_NOTE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MiB safety guard
const DEFAULT_SEARCH_LIMIT = 50;
const MAX_SEARCH_LIMIT = 200;
const SEARCH_BATCH_SIZE = 16;

let cachedScan: VaultScanResult | null = null;

async function scanDirectoryRecursive(
  rootRealPath: string,
  currentDirPath: string,
  relativeDirPosix: string,
  visitedRealDirs: Set<string>,
  flatFiles: VaultFileNode[],
): Promise<{ nodes: VaultTreeNode[]; noteCount: number; folderCount: number }> {
  const entries = await readdir(currentDirPath, { withFileTypes: true });
  const folders: VaultFolderNode[] = [];
  const files: VaultFileNode[] = [];
  let folderCount = 0;

  for (const entry of entries) {
    if (isIgnoredEntryName(entry.name)) {
      continue;
    }

    const fullPath = resolve(currentDirPath, entry.name);
    let entryRealPath: string;
    let entryStats;
    try {
      entryRealPath = await realpath(fullPath);
      if (!isPathWithinRoot(rootRealPath, entryRealPath)) {
        continue;
      }
      entryStats = await stat(entryRealPath);
    } catch {
      continue;
    }

    const nextRelativePosix = relativeDirPosix
      ? posix.join(relativeDirPosix, entry.name)
      : entry.name;

    if (entryStats.isDirectory()) {
      if (visitedRealDirs.has(entryRealPath)) {
        continue;
      }
      visitedRealDirs.add(entryRealPath);

      const nested = await scanDirectoryRecursive(
        rootRealPath,
        entryRealPath,
        nextRelativePosix,
        visitedRealDirs,
        flatFiles,
      );

      if (nested.noteCount > 0) {
        folders.push({
          type: 'folder',
          name: entry.name,
          relativePath: nextRelativePosix,
          noteCount: nested.noteCount,
          children: nested.nodes,
        });
        folderCount += 1 + nested.folderCount;
      }
    } else if (entryStats.isFile() && isMarkdownFile(entry.name)) {
      const fileNode: VaultFileNode = {
        type: 'file',
        name: entry.name,
        title: stripMarkdownExtension(entry.name),
        relativePath: nextRelativePosix,
        sizeBytes: entryStats.size,
        modifiedAt: entryStats.mtime.toISOString(),
      };
      files.push(fileNode);
      flatFiles.push(fileNode);
    }
  }

  folders.sort((a, b) => compareNamesPl(a.name, b.name));
  files.sort((a, b) => compareNamesPl(a.title, b.title));

  const noteCount =
    files.length + folders.reduce((sum, folder) => sum + folder.noteCount, 0);

  return {
    nodes: [...folders, ...files],
    noteCount,
    folderCount,
  };
}

async function resolveSafeNotePath(
  vaultPath: string,
  relativePath: string,
): Promise<{ fullPath: string; normalizedRelativePosix: string }> {
  if (typeof relativePath !== 'string' || relativePath.trim().length === 0) {
    throw new Error('Nieprawidłowa ścieżka notatki.');
  }

  const normalizedPosix = posix
    .normalize(relativePath.replace(/\\/g, '/'))
    .replace(/^\/+/, '');

  const segments = normalizedPosix.split('/').filter(Boolean);
  if (
    segments.length === 0 ||
    segments.some((segment) => segment === '..' || isIgnoredEntryName(segment))
  ) {
    throw new Error('Dostęp do podanej ścieżki jest zabroniony.');
  }

  const fileName = segments[segments.length - 1];
  if (!fileName || !isMarkdownFile(fileName)) {
    throw new Error('Obsługiwane są wyłącznie pliki Markdown (.md).');
  }

  const vaultRealPath = await realpath(vaultPath);
  const candidatePath = resolve(vaultRealPath, ...segments);
  if (!isPathWithinRoot(vaultRealPath, candidatePath)) {
    throw new Error('Ścieżka wykracza poza katalog Vault.');
  }

  const fileRealPath = await realpath(candidatePath);
  if (!isPathWithinRoot(vaultRealPath, fileRealPath)) {
    throw new Error('Dowiązanie symboliczne wskazuje poza katalog Vault.');
  }

  return {
    fullPath: fileRealPath,
    normalizedRelativePosix: segments.join('/'),
  };
}

export async function getVaultConfig(): Promise<VaultConfigResponse> {
  const config = await readAppConfig();
  if (!config.vaultPath) {
    return { vaultPath: null, exists: false };
  }
  const exists = await isAccessibleDirectory(config.vaultPath);
  return { vaultPath: config.vaultPath, exists };
}

export async function scanVault(
  explicitVaultPath?: string,
): Promise<VaultScanResult | null> {
  const targetPath = explicitVaultPath ?? (await readAppConfig()).vaultPath;
  if (!targetPath) {
    cachedScan = null;
    return null;
  }

  if (!(await isAccessibleDirectory(targetPath))) {
    cachedScan = null;
    throw new Error(
      `Wybrany folder Vault nie istnieje lub brak do niego dostępu: ${targetPath}`,
    );
  }

  const rootRealPath = await realpath(targetPath);
  const visited = new Set<string>([rootRealPath]);
  const flatFiles: VaultFileNode[] = [];

  const scanned = await scanDirectoryRecursive(
    rootRealPath,
    rootRealPath,
    '',
    visited,
    flatFiles,
  );

  flatFiles.sort((a, b) => compareNamesPl(a.relativePath, b.relativePath));

  const result: VaultScanResult = {
    vaultPath: targetPath,
    vaultName: basename(targetPath) || targetPath,
    tree: scanned.nodes,
    files: flatFiles,
    totalNotes: flatFiles.length,
    totalFolders: scanned.folderCount,
    scannedAt: new Date().toISOString(),
  };

  cachedScan = result;
  return result;
}

export async function selectVaultFolder(
  parentWindow: BrowserWindow | null,
): Promise<VaultSelectFolderResponse> {
  const dialogOptions: Electron.OpenDialogOptions = {
    title: 'Wybierz katalog Obsidian Vault',
    buttonLabel: 'Wybierz Vault',
    properties: ['openDirectory'],
  };

  const selection = parentWindow
    ? await dialog.showOpenDialog(parentWindow, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions);

  if (selection.canceled || selection.filePaths.length === 0) {
    return { canceled: true, vault: null };
  }

  const selectedPath = selection.filePaths[0];
  await updateAppConfig({ vaultPath: selectedPath });
  const vault = await scanVault(selectedPath);

  return { canceled: false, vault };
}

export async function readVaultNote(relativePath: string): Promise<VaultNote> {
  const config = await readAppConfig();
  if (!config.vaultPath) {
    throw new Error('Nie wybrano jeszcze katalogu Obsidian Vault.');
  }

  if (!cachedScan || cachedScan.vaultPath !== config.vaultPath) {
    await scanVault(config.vaultPath);
  }

  const { fullPath, normalizedRelativePosix } = await resolveSafeNotePath(
    config.vaultPath,
    relativePath,
  );

  const fileStats = await stat(fullPath);
  if (!fileStats.isFile()) {
    throw new Error('Wskazana ścieżka nie jest plikiem.');
  }
  if (fileStats.size > MAX_NOTE_SIZE_BYTES) {
    throw new Error(
      'Plik przekracza bezpieczny limit rozmiaru podglądu (10 MB).',
    );
  }

  const rawContent = await readFile(fullPath, 'utf-8');
  const { content, frontmatter, frontmatterError } =
    parseFrontmatterSafe(rawContent);

  const name = posix.basename(normalizedRelativePosix);
  const folderRaw = posix.dirname(normalizedRelativePosix);
  const folder = folderRaw === '.' ? '' : folderRaw;
  const title = stripMarkdownExtension(name);

  const files = cachedScan?.files ?? [];
  const tags = extractTags(frontmatter, content);
  const wikiLinks = extractWikiLinks(content, normalizedRelativePosix, files);

  return {
    relativePath: normalizedRelativePosix,
    name,
    title,
    folder,
    content,
    frontmatter,
    frontmatterError,
    tags,
    wikiLinks,
    wordCount: countWords(content),
    sizeBytes: fileStats.size,
    modifiedAt: fileStats.mtime.toISOString(),
  };
}

export async function searchVaultNotes(
  rawQuery: string,
  rawLimit?: number,
): Promise<VaultSearchResult[]> {
  const query = rawQuery.trim();
  if (query.length === 0) {
    return [];
  }

  const config = await readAppConfig();
  if (!config.vaultPath) {
    return [];
  }

  if (!cachedScan || cachedScan.vaultPath !== config.vaultPath) {
    await scanVault(config.vaultPath);
  }

  const scan = cachedScan;
  if (!scan || scan.files.length === 0) {
    return [];
  }

  const limit = Math.min(
    MAX_SEARCH_LIMIT,
    Math.max(1, Math.floor(rawLimit ?? DEFAULT_SEARCH_LIMIT)),
  );

  const lowerQuery = query.toLowerCase();
  const foldedQuery = foldPolishText(query);
  const matchesText = (haystack: string): boolean =>
    haystack.toLowerCase().includes(lowerQuery) ||
    foldPolishText(haystack).includes(foldedQuery);

  interface RankedResult {
    score: number;
    result: VaultSearchResult;
  }

  const ranked: RankedResult[] = [];
  const vaultPath = config.vaultPath;

  for (let i = 0; i < scan.files.length; i += SEARCH_BATCH_SIZE) {
    const batch = scan.files.slice(i, i + SEARCH_BATCH_SIZE);
    const batchResults = await Promise.all(
      batch.map(async (file): Promise<RankedResult | null> => {
        const matchSources: SearchMatchSource[] = [];
        let score = 0;

        const titleExact =
          file.title.toLowerCase() === lowerQuery ||
          foldPolishText(file.title) === foldedQuery;

        if (titleExact) {
          score += 120;
          matchSources.push('title');
        } else if (matchesText(file.title)) {
          score += 80;
          matchSources.push('title');
        } else if (matchesText(file.relativePath)) {
          score += 35;
          matchSources.push('title');
        }

        let snippet: string | null = null;

        if (file.sizeBytes <= MAX_NOTE_SIZE_BYTES) {
          try {
            const { fullPath } = await resolveSafeNotePath(
              vaultPath,
              file.relativePath,
            );
            const rawContent = await readFile(fullPath, 'utf-8');
            const { content, frontmatter } = parseFrontmatterSafe(rawContent);
            const tags = extractTags(frontmatter, content);

            if (tags.some((tag) => matchesText(tag))) {
              score += 45;
              matchSources.push('tag');
            }

            if (matchesText(content)) {
              score += 30;
              matchSources.push('content');
              snippet = extractSnippet(content, query);
            }
          } catch {
            // Skip unreadable file without failing the entire search.
          }
        }

        if (score === 0) {
          return null;
        }

        const folderRaw = posix.dirname(file.relativePath);
        return {
          score,
          result: {
            relativePath: file.relativePath,
            title: file.title,
            folder: folderRaw === '.' ? '' : folderRaw,
            matchSources,
            snippet,
            modifiedAt: file.modifiedAt,
          },
        };
      }),
    );

    for (const item of batchResults) {
      if (item) {
        ranked.push(item);
      }
    }
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      compareNamesPl(a.result.title, b.result.title) ||
      compareNamesPl(a.result.relativePath, b.result.relativePath),
  );

  return ranked.slice(0, limit).map((item) => item.result);
}
