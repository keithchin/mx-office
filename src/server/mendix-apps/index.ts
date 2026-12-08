// ☁️ My Mendix apps, the office's side: the apps the connected Mendix account is a member of (./api.ts), matched to
// this machine (./scan.ts) and to the office's projects, and Clone from Team Server for one that isn't here yet.
//
// - The user id the list is asked for is found once (./api.ts whoAmI) and kept in `<data>/mendix-apps/me.json`
//   with a short hash of the token, so a new token finds it again. The token itself is never written or returned.
// - Without a Mendix token (a test office never has one) nothing is asked: the view says so.
// - The list is kept a minute; the scan runs on every view (it reads a few small files).
// - A clone goes to `<projects home>/mendix/<app>` (a number added when that's taken), with the token for that one
//   git command only (team-server/git.ts), and gets the `.git/config` Studio Pro reads to call it a Team Server app
//   (team-server/studio-copy.ts studioProConfig). Clones run in the background; the view says how each is doing.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { Ctx } from '../office/context.js';
import { credential } from '../connections/resolve.js';
import { teamServerAt } from '../team-server/project.js';
import { gitRefusalWords, tsGit, type TsGit } from '../team-server/git.js';
import { studioProConfig } from '../team-server/studio-copy.js';
import { STALL_TUNING, FETCH_MS } from '../team-server/sync.js';
import { LONGPATHS_CLONE_ARGS } from '../longpaths.js';
import { runCommand } from '../wizard/run.js';
import { isExpertProject } from '../expert/mode.js';
import { teamServerUrl } from '../../shared/team-server.js';
import { appSlug, looseName, MENDIX_ID_RE, type CloneState, type MendixApp, type MendixAppRow, type MendixAppsView, type MendixMember, type OtherFolder } from '../../shared/mendix-apps.js';
import { listUserApps, MxRefusal, whoAmI, type Fetch } from './api.js';
import { folderKey, scanFolders, type LocalFolder, type ScanRoots } from './scan.js';

const LIST_TTL_MS = 60_000;
const NOTES = 'refs/notes/mx_metadata';

export interface ProjectLook {
  id: string;
  dir: string;
  mode: 'expert' | 'team';
  /** Its Team Server app id, from its project record. */
  appId?: string;
}

export interface MendixAppsDeps {
  token?: () => string | undefined;
  fetch?: Fetch;
  /** The folders to look at (tests pass fixture roots). */
  roots?: () => ScanRoots;
  projects?: () => ProjectLook[];
  /** git with the token (tests pass a fake). */
  git?: (token: string) => TsGit;
  gitName?: () => Promise<string | undefined>;
  now?: () => number;
}

export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex').slice(0, 16);

/** Every app row and the folders no app took. Pure: the service's matching. */
export function matchApps(apps: MendixApp[], folders: LocalFolder[], projects: ProjectLook[], clones: Map<string, CloneState>): { rows: MendixAppRow[]; others: OtherFolder[] } {
  const projectAt = new Map(projects.map((p) => [folderKey(p.dir), p]));
  const used = new Set<string>();
  const rows = apps.map((a): MendixAppRow => {
    const byRecord = projects.find((p) => p.appId === a.projectId);
    const byId = folders.filter((f) => f.appIds.includes(a.projectId));
    const asProject = byRecord ?? byId.map((f) => projectAt.get(folderKey(f.dir))).find(Boolean);
    for (const f of byId) used.add(folderKey(f.dir));
    if (asProject) {
      used.add(folderKey(asProject.dir));
      return { ...a, place: { kind: 'project', floorId: asProject.id, mode: asProject.mode, dir: asProject.dir } };
    }
    if (byId.length) return { ...a, place: { kind: 'local', dir: byId[0].dir } };
    const want = looseName(a.name);
    const byName = folders.find((f) => !f.appIds.length && !used.has(folderKey(f.dir)) && (looseName(f.name) === want || (f.mpr && looseName(f.mpr) === want)));
    if (byName) {
      used.add(folderKey(byName.dir));
      const p = projectAt.get(folderKey(byName.dir));
      return { ...a, place: p ? { kind: 'project', floorId: p.id, mode: p.mode, dir: p.dir } : { kind: 'local', dir: byName.dir, byName: true } };
    }
    const clone = clones.get(a.projectId);
    return { ...a, place: { kind: 'remote', canClone: a.role?.model !== false, ...(clone ? { clone } : {}) } };
  });
  const others = folders
    .filter((f) => !used.has(folderKey(f.dir)) && f.mpr)
    .map((f): OtherFolder => {
      const p = projectAt.get(folderKey(f.dir));
      return { dir: f.dir, name: f.name, ...(f.mpr ? { mpr: f.mpr } : {}), ...(p ? { floorId: p.id } : {}) };
    });
  return { rows, others };
}

/** A free folder for a clone: `<base>/<slug>`, else `<slug>-2`, `-3`… */
export function cloneDest(base: string, name: string): string {
  const slug = appSlug(name);
  for (let n = 1; n < 100; n++) {
    const d = path.join(base, n === 1 ? slug : `${slug}-${n}`);
    if (!existsSync(d)) return d;
    try {
      if (!readdirSync(d).length) return d;
    } catch {
      // not readable: try the next
    }
  }
  return path.join(base, `${slug}-${Date.now()}`);
}

export class MendixAppsService {
  private list?: { hash: string; at: number; me: MendixMember; apps: MendixApp[] };
  private pickable: MendixMember[] = [];
  readonly clones = new Map<string, CloneState>();
  private running = new Map<string, Promise<void>>();

  constructor(
    private ctx: Pick<Ctx, 'cfg' | 'floors' | 'building'>,
    private o: MendixAppsDeps = {},
  ) {}

  private get meFile() {
    return path.join(this.ctx.cfg.dataDir, 'mendix-apps', 'me.json');
  }
  private now() {
    return (this.o.now ?? Date.now)();
  }
  private token() {
    return (this.o.token ?? (() => credential('mendix')))()?.trim() || undefined;
  }

  projects(): ProjectLook[] {
    if (this.o.projects) return this.o.projects();
    return [...this.ctx.floors.values()].map((f) => {
      const ts = teamServerAt(f.dir);
      return { id: f.id, dir: f.dir, mode: isExpertProject(f) ? 'expert' : 'team', ...(ts ? { appId: ts.projectId.toLowerCase() } : {}) };
    });
  }

  private folders(): LocalFolder[] {
    const roots = this.o.roots?.() ?? { projectsDir: this.ctx.building.projectsDir, exact: this.projects().map((p) => p.dir) };
    return scanFolders(roots);
  }

  private storedMe(hash: string): MendixMember | undefined {
    try {
      const v = JSON.parse(readFileSync(this.meFile, 'utf8')) as { token?: unknown; userId?: unknown; fullName?: unknown };
      return v.token === hash && typeof v.userId === 'string' && MENDIX_ID_RE.test(v.userId) ? { userId: v.userId, fullName: typeof v.fullName === 'string' ? v.fullName : '' } : undefined;
    } catch {
      return undefined;
    }
  }

  private saveMe(hash: string, me: MendixMember) {
    mkdirSync(path.dirname(this.meFile), { recursive: true });
    writeFileSync(this.meFile, `${JSON.stringify({ token: hash, userId: me.userId, fullName: me.fullName, at: this.now() }, null, 2)}\n`);
  }

  private async gitName(): Promise<string | undefined> {
    if (this.o.gitName) return this.o.gitName();
    const r = await runCommand('git', ['config', '--global', 'user.name'], { cwd: this.ctx.cfg.dataDir, env: process.env, timeoutMs: 10_000, allowFail: true }).catch(() => undefined);
    return r?.stdout.trim() || undefined;
  }

  /** The list: the apps and where each stands here. `fresh` asks Mendix again. */
  async view(fresh = false): Promise<MendixAppsView> {
    const token = this.token();
    if (!token) return { state: 'no-token' };
    const folders = this.folders();
    const projects = this.projects();
    const others = () => matchApps([], folders, projects, this.clones).others;
    const hash = tokenHash(token);
    const d = { token, ...(this.o.fetch ? { fetch: this.o.fetch } : {}) };
    try {
      let list = this.list?.hash === hash && !fresh && this.now() - this.list.at < LIST_TTL_MS ? this.list : undefined;
      if (!list) {
        let me = this.storedMe(hash);
        if (!me) {
          const known = [...folders.flatMap((f) => f.appIds), ...projects.flatMap((p) => (p.appId ? [p.appId] : []))];
          const who = await whoAmI(d, known, await this.gitName());
          if ('error' in who) return { state: 'error', error: who.error, others: others() };
          if ('pick' in who) {
            this.pickable = who.pick;
            return { state: 'pick', members: who.pick, others: others() };
          }
          me = who.me;
          this.saveMe(hash, me);
        }
        list = { hash, at: this.now(), me, apps: await listUserApps(d, me.userId) };
        this.list = list;
      }
      const { rows, others: rest } = matchApps(list.apps, folders, projects, this.clones);
      return { state: 'ok', me: list.me, apps: rows, others: rest, at: list.at };
    } catch (err) {
      const msg = err instanceof MxRefusal ? err.message : `Couldn’t read your Mendix apps: ${String((err as Error).message).replaceAll(token, '…').slice(0, 200)}`;
      return { state: 'error', error: msg, others: others() };
    }
  }

  /** The person said which member they are (after a pick). */
  pick(userId: string): { ok: true } | { error: string } {
    const token = this.token();
    if (!token) return { error: 'Connect your Mendix account in Settings › Connections first' };
    const m = this.pickable.find((x) => x.userId === String(userId).toLowerCase());
    if (!m) return { error: 'That isn’t one of the members to pick from: open the list again' };
    this.saveMe(tokenHash(token), m);
    this.list = undefined;
    return { ok: true };
  }

  /** Starts cloning one of the person's apps from Team Server; how it goes is in the view. */
  async clone(projectId: string): Promise<{ dir: string } | { error: string }> {
    const token = this.token();
    if (!token) return { error: 'Connect your Mendix account in Settings › Connections first' };
    const id = String(projectId ?? '').toLowerCase();
    if (!MENDIX_ID_RE.test(id)) return { error: 'No such app' };
    const v = await this.view();
    if (v.state !== 'ok') return { error: v.state === 'error' ? v.error : 'Open the list first' };
    const app = v.apps.find((a) => a.projectId === id);
    if (!app) return { error: 'That app isn’t in your Mendix apps' };
    if (app.place.kind !== 'remote') return { error: `${app.name} is already on this machine: ${app.place.dir}` };
    if (!app.place.canClone) return { error: `Your role on ${app.name} has no access to its model, so Team Server won’t give it to you` };
    if (this.running.has(id)) return { dir: this.clones.get(id)!.dir };
    const base = path.join(this.ctx.building.projectsDir, 'mendix');
    const dir = cloneDest(base, app.name);
    this.clones.set(id, { state: 'running', dir, at: this.now() });
    const job = this.runClone(token, id, dir).finally(() => this.running.delete(id));
    this.running.set(id, job);
    return { dir };
  }

  /** Waits for a clone (tests). */
  settled(projectId: string) {
    return this.running.get(projectId) ?? Promise.resolve();
  }

  private async runClone(token: string, id: string, dir: string): Promise<void> {
    const g = this.o.git ? this.o.git(token) : tsGit({ token, env: process.env });
    const url = teamServerUrl(id);
    try {
      mkdirSync(path.dirname(dir), { recursive: true });
      const r = await g.auth(path.dirname(dir), [...LONGPATHS_CLONE_ARGS, ...STALL_TUNING, 'clone', '--no-progress', url, dir], { timeoutMs: 30 * 60_000, allowFail: true });
      if (r.code !== 0) throw new Error(gitRefusalWords(r.tail.join(' ') || `git clone exit ${r.code}`));
      // Studio Pro's history notes (it reads the model's version from them), then what it reads to call it a Team Server app.
      await g.auth(dir, ['fetch', '--quiet', 'origin', `+${NOTES}:${NOTES}`], { timeoutMs: FETCH_MS, allowFail: true });
      await studioProConfig(dir, { url, projectId: id });
      this.clones.set(id, { state: 'done', dir, at: this.now() });
    } catch (err) {
      this.clones.set(id, { state: 'failed', dir, error: g.hide((err as Error).message).slice(0, 400), at: this.now() });
    }
  }
}

const offices = new WeakMap<object, MendixAppsService>();

/** The office's one. */
export function mendixAppsOf(ctx: Pick<Ctx, 'cfg' | 'floors' | 'building'>, o?: MendixAppsDeps): MendixAppsService {
  let s = offices.get(ctx.cfg);
  if (!s) offices.set(ctx.cfg, (s = new MendixAppsService(ctx, o)));
  return s;
}
