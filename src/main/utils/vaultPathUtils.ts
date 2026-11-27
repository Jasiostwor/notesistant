import { stat } from 'node:fs/promises';
import { extname, sep } from 'node:path';

/**
 * System/hidden directories always ignored inside an Obsidian Vault.
 */
export const IGNORED_VAULT_DIRECTORIES = new Set([
  '.obsidian',
  '.git',
  '.trash',
  'node_modules',
]);

export function isIgnoredEntryName(name: string): boolean {
  return name.startsWith('.') || IGNORED_VAULT_DIRECTORIES.has(name);
}

export function isIgnoredRelativePath(relPosixPath: string): boolean {
  const segments = relPosixPath.split('/').filter(Boolean);
  if (segments.length === 0) {
    return true;
  }
  return segments.some((segment) => isIgnoredEntryName(segment));
}

export function isMarkdownFile(filePath: string): boolean {
  return extname(filePath).toLowerCase() === '.md';
}

export function stripMarkdownExtension(fileName: string): string {
  return fileName.replace(/\.md$/i, '');
}

export function isPathWithinRoot(
  rootRealPath: string,
  candidatePath: string,
): boolean {
  if (candidatePath === rootRealPath) {
    return true;
  }
  const prefix = rootRealPath.endsWith(sep)
    ? rootRealPath
    : `${rootRealPath}${sep}`;
  return candidatePath.startsWith(prefix);
}

export async function isAccessibleDirectory(dirPath: string): Promise<boolean> {
  try {
    const info = await stat(dirPath);
    return info.isDirectory();
  } catch {
    return false;
  }
}
