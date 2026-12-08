// Which Mendix app folders are on this machine, for ☁️ My Mendix apps: reads files only (a folder's `.git/config`
// and its listing), never runs git. A folder's Team Server app id is Studio Pro's `mendix.sprintr-project-id`, else
// the id in a remote URL on Team Server (`git.api.mendix.com/<id>.git`, or the older teamserver.sprintr.com).
// Where it looks: the projects home (its folders and their folders), ~/Mendix (Studio Pro's default) and every
// office project's own folder. Studio copies (`.studio-pro`), dot folders and node_modules are skipped.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MENDIX_ID_RE } from '../../shared/mendix-apps.js';

export interface LocalFolder {
  dir: string;
  name: string;
  /** The .mpr's file name without the extension, when there is one at the folder's root. */
  mpr?: string;
  /** Team Server app ids the folder names (lower case). */
  appIds: string[];
}

const SKIP = new Set(['node_modules', 'deployment', 'theme-cache', 'javasource', 'resources', 'widgets']);
const ID_IN_URL = /(?:git\.api\.mendix\.com|teamserver\.sprintr\.com)\/+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

const isDir = (p: string) => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** The Team Server app ids a git config's text names. */
export function appIdsInGitConfig(text: string): string[] {
  const ids = new Set<string>();
  const sprintr = /^\s*sprintr-project-id\s*=\s*"?([0-9a-fA-F-]{36})"?\s*$/m.exec(text);
  if (sprintr && MENDIX_ID_RE.test(sprintr[1])) ids.add(sprintr[1].toLowerCase());
  for (const m of text.matchAll(ID_IN_URL)) ids.add(m[1].toLowerCase());
  return [...ids];
}

/** The folder as an app folder (an .mpr at its root, or a Team Server id in its git config), else undefined. */
export function lookAtFolder(dir: string): LocalFolder | undefined {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return undefined;
  }
  const mpr = names.find((n) => n.toLowerCase().endsWith('.mpr'));
  let appIds: string[] = [];
  try {
    // A worktree's .git is a file: its app ids are its main checkout's, which is scanned on its own.
    if (isDir(path.join(dir, '.git'))) appIds = appIdsInGitConfig(readFileSync(path.join(dir, '.git', 'config'), 'utf8'));
  } catch {
    // no readable config
  }
  if (!mpr && !appIds.length) return undefined;
  return { dir: path.resolve(dir), name: path.basename(dir), ...(mpr ? { mpr: mpr.slice(0, -4) } : {}), appIds };
}

const children = (dir: string) => {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name.toLowerCase()))
      .map((e) => path.join(dir, e.name));
  } catch {
    return [];
  }
};

export interface ScanRoots {
  /** The office's projects home: looked at two levels down (`<owner>/<name>`). */
  projectsDir?: string;
  /** Folders looked at one level down (default: ~/Mendix). */
  shallow?: string[];
  /** Folders looked at themselves (the office projects'). */
  exact?: string[];
}

const key = (p: string) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));

/** Every app folder under the roots, each once, sorted by name. */
export function scanFolders(roots: ScanRoots): LocalFolder[] {
  const seen = new Map<string, LocalFolder>();
  const look = (dir: string) => {
    if (seen.has(key(dir)) || dir.split(/[\\/]/).includes('.studio-pro')) return;
    const f = lookAtFolder(dir);
    if (f) seen.set(key(dir), f);
  };
  for (const d of roots.exact ?? []) look(d);
  for (const d of roots.shallow ?? [path.join(os.homedir(), 'Mendix')]) for (const c of children(d)) look(c);
  if (roots.projectsDir) {
    for (const owner of children(roots.projectsDir)) {
      look(owner);
      for (const c of children(owner)) look(c);
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export const folderKey = key;
