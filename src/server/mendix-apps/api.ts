// The Mendix calls behind ☁️ My Mendix apps, all reads with the person's token (`Authorization: MxToken <pat>`,
// never in a URL, a log line or an error):
//   - the Projects API v2 `GET /users/{user-id}/projects` (scope mx:app:metadata:read): the apps a user is a member
//     of, 100 a page. A member may only ask for their own user id; a Mendix company admin may ask for anyone's.
//   - there is no "who am I" call, so the user id is found from an app we know (a folder's Team Server app id, an
//     office project's record, else the Deploy API v4 app list): its members (`GET /projects/{id}/members`), then
//     each member's list asked for one row. Exactly one answers: that's you. Several (an admin): the person picks.

import { MENDIX_ENDPOINTS, type TeamServerEndpoints } from '../../shared/team-server.js';
import { MENDIX_ID_RE, type MendixApp, type MendixMember } from '../../shared/mendix-apps.js';
import { errorText } from '../team-server/api.js';

export type Fetch = typeof fetch;

export interface MxApiDeps {
  token: string;
  endpoints?: TeamServerEndpoints;
  fetch?: Fetch;
}

const REQUEST_MS = 20_000;
/** Members asked "are you the one" at most (each is one small call). */
export const MAX_PROBES = 30;
/** Pages of 100 at most (1,000 apps). */
const MAX_PAGES = 10;

/** A refusal in words a person can act on. */
export class MxRefusal extends Error {
  override name = 'MxRefusal';
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

export function listRefusalWords(status: number, said: string): string {
  if (status === 401) return `The Mendix token was refused (401${said ? `: ${said}` : ''}): it may have expired. Make a new one at https://user-settings.mendix.com and save it in Settings › Connections.`;
  if (status === 403) return `The Mendix token can’t read your apps (403${said ? `: ${said}` : ''}): it needs the mx:app:metadata:read scope. Add it to the token at https://user-settings.mendix.com (or make a new one) and save it in Settings › Connections.`;
  return `The Mendix Projects API answered ${status}${said ? `: ${said}` : ''}. Try again in a few minutes.`;
}

async function get(d: MxApiDeps, url: string): Promise<{ status: number; json: unknown }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_MS);
  try {
    const res = await (d.fetch ?? fetch)(url, { headers: { Authorization: `MxToken ${d.token}`, Accept: 'application/json' }, signal: ctrl.signal });
    const text = await res.text();
    let json: unknown = text;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      // not JSON: kept as text
    }
    return { status: res.status, json };
  } catch (err) {
    const msg = (err as Error).name === 'AbortError' ? 'took longer than 20 s' : (err as Error).message;
    throw new MxRefusal(`Couldn’t reach Mendix (${msg.replaceAll(d.token, '…')}). If curl works from this machine, start the office with NODE_USE_ENV_PROXY=1.`);
  } finally {
    clearTimeout(timer);
  }
}

const projectsBase = (d: MxApiDeps) => (d.endpoints ?? MENDIX_ENDPOINTS).projectsApi.replace(/\/+$/, '');
const deployBase = (d: MxApiDeps) => (d.endpoints ?? MENDIX_ENDPOINTS).deployApi?.replace(/\/+$/, '') ?? 'https://deploy.mendix.com/api/v4';
const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

/** One item of a user's project list, cleaned. */
export function appOf(v: unknown): MendixApp | undefined {
  const o = v as Record<string, unknown> | undefined;
  const id = str(o?.projectId);
  if (!o || !id || !MENDIX_ID_RE.test(id)) return undefined;
  const role = o.role as Record<string, unknown> | undefined;
  const account = o.account as Record<string, unknown> | undefined;
  return {
    projectId: id.toLowerCase(),
    name: (str(o.name) ?? id).slice(0, 120),
    ...(str(o.description) ? { description: str(o.description)!.slice(0, 300) } : {}),
    active: o.active !== false,
    ...(str(account?.accountName) ? { accountName: str(account?.accountName)!.slice(0, 100) } : {}),
    ...(role ? { role: { ...(str(role.name) ? { name: str(role.name)!.slice(0, 60) } : {}), admin: role.isAdministrator === true, model: role.hasRepositoryAccess === true } } : {}),
  };
}

/** Every app `userId` is a member of, all pages, sorted by name. */
export async function listUserApps(d: MxApiDeps, userId: string): Promise<MendixApp[]> {
  const out: MendixApp[] = [];
  for (let page = 0, offset = 0; page < MAX_PAGES; page++) {
    const r = await get(d, `${projectsBase(d)}/users/${encodeURIComponent(userId)}/projects?limit=100&offset=${offset}`);
    if (r.status !== 200) throw new MxRefusal(listRefusalWords(r.status, errorText(r.json)), r.status);
    const body = r.json as { items?: unknown[]; page?: { totalElements?: unknown } } | undefined;
    const items = Array.isArray(body?.items) ? body!.items : [];
    for (const it of items) {
      const a = appOf(it);
      if (a) out.push(a);
    }
    offset += items.length;
    const total = typeof body?.page?.totalElements === 'number' ? body.page.totalElements : offset;
    if (!items.length || offset >= total) break;
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** An app's members (userId, fullName), whichever shape the API answers (flat, or under `user`). */
export async function membersOf(d: MxApiDeps, projectId: string): Promise<MendixMember[] | { status: number; said: string }> {
  const r = await get(d, `${projectsBase(d)}/projects/${encodeURIComponent(projectId)}/members?limit=100`);
  if (r.status !== 200) return { status: r.status, said: errorText(r.json) };
  const body = r.json as { items?: unknown[] } | unknown[] | undefined;
  const items = Array.isArray(body) ? body : Array.isArray((body as { items?: unknown[] })?.items) ? (body as { items: unknown[] }).items : [];
  const out: MendixMember[] = [];
  for (const it of items) {
    const o = it as Record<string, unknown>;
    const u = (o?.user as Record<string, unknown> | undefined) ?? o;
    const userId = str(u?.userId) ?? str(o?.userId);
    if (!userId || !MENDIX_ID_RE.test(userId) || out.some((m) => m.userId === userId)) continue;
    out.push({ userId: userId.toLowerCase(), fullName: (str(u?.fullName) ?? str(o?.fullName) ?? 'A team member').slice(0, 80) });
  }
  return out;
}

/** The Deploy API v4's app list, for its app ids only (the last way to find an app we know). */
export async function deployAppIds(d: MxApiDeps): Promise<string[]> {
  try {
    const r = await get(d, `${deployBase(d)}/apps`);
    if (r.status !== 200 || !Array.isArray(r.json)) return [];
    const ids = (r.json as Record<string, unknown>[]).map((a) => str(a?.projectId) ?? str(a?.ProjectId) ?? str(a?.id)).filter((x): x is string => !!x && MENDIX_ID_RE.test(x));
    return [...new Set(ids.map((x) => x.toLowerCase()))];
  } catch {
    return [];
  }
}

export type WhoAmI = { me: MendixMember } | { pick: MendixMember[] } | { error: string };

/**
 * Finds the token's own user id from apps we know: the members of the first app that lists them, each asked for one
 * row of their app list. One answer is you; several (a company admin can read anyone's) is a pick, unless one
 * member's name is `gitName` (the person's own git user.name).
 */
export async function whoAmI(d: MxApiDeps, knownApps: string[], gitName?: string): Promise<WhoAmI> {
  let ids = [...new Set(knownApps.map((x) => x.toLowerCase()).filter((x) => MENDIX_ID_RE.test(x)))];
  if (!ids.length) ids = await deployAppIds(d);
  if (!ids.length) return { error: 'The office couldn’t find any Mendix app it knows yet to find your Mendix user from. Clone or open one Team Server app on this machine (or create one with ✨ New project), then open this list again.' };
  let lastRefusal: { status: number; said: string } | undefined;
  for (const id of ids.slice(0, 5)) {
    const members = await membersOf(d, id);
    if (!Array.isArray(members)) {
      lastRefusal = members;
      if (members.status === 401 || members.status === 403) break;
      continue;
    }
    const yes: MendixMember[] = [];
    for (const m of members.slice(0, MAX_PROBES)) {
      const r = await get(d, `${projectsBase(d)}/users/${encodeURIComponent(m.userId)}/projects?limit=1`);
      if (r.status === 200) yes.push(m);
      else if (r.status === 401) return { error: listRefusalWords(401, errorText(r.json)) };
    }
    if (yes.length === 1) return { me: yes[0] };
    if (yes.length > 1) {
      const named = gitName ? yes.filter((m) => m.fullName.trim().toLowerCase() === gitName.trim().toLowerCase()) : [];
      return named.length === 1 ? { me: named[0] } : { pick: yes };
    }
  }
  if (lastRefusal) return { error: listRefusalWords(lastRefusal.status, lastRefusal.said) };
  return { error: 'Mendix didn’t say which member of your apps you are. Check that the token in Settings › Connections is your own and has the mx:app:metadata:read scope.' };
}
