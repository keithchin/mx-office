// ☁️ My Mendix apps (server/mendix-apps/): every Mendix app the connected Mendix account is a member of, from the
// Projects API v2 (`GET /users/{user-id}/projects`, scope mx:app:metadata:read), matched to what is on this machine:
// an office project, a folder (found by its Team Server app id, or by name), or nothing yet (clone it from Team Server).

/** One app the account is a member of, as the Projects API says it (only what the list shows). */
export interface MendixApp {
  projectId: string;
  name: string;
  description?: string;
  active: boolean;
  accountName?: string;
  role?: { name?: string; admin: boolean; model: boolean };
}

/** Where an app stands on this machine. */
export type MendixAppPlace =
  | { kind: 'project'; floorId: string; mode: 'expert' | 'team'; dir: string }
  | { kind: 'local'; dir: string; byName?: boolean }
  | { kind: 'remote'; canClone: boolean; clone?: CloneState };

export interface CloneState {
  state: 'running' | 'done' | 'failed';
  dir: string;
  error?: string;
  at: number;
}

export interface MendixAppRow extends MendixApp {
  place: MendixAppPlace;
}

/** A folder with an .mpr that no app of the account matched (its origin is GitHub, say). */
export interface OtherFolder {
  dir: string;
  name: string;
  mpr?: string;
  floorId?: string;
}

export interface MendixMember {
  userId: string;
  fullName: string;
}

export type MendixAppsView =
  | { state: 'no-token' }
  | { state: 'error'; error: string; others: OtherFolder[] }
  /** Several members answered as "you" (a Mendix company admin): the person picks. */
  | { state: 'pick'; members: MendixMember[]; others: OtherFolder[] }
  | { state: 'ok'; me: MendixMember; apps: MendixAppRow[]; others: OtherFolder[]; at: number };

/** A Mendix id (the Portal's GUIDs): anything else is refused before it reaches a URL. */
export const MENDIX_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A folder name from an app name: lower case, letters, digits and dashes. */
export function appSlug(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return s.slice(0, 60) || 'mendix-app';
}

/** Names compared loosely (case, spaces, dashes and underscores don't count). */
export const looseName = (s: string) => s.toLowerCase().replace(/[\s_\-.]+/g, '');
