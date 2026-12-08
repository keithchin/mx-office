// "Built" for the Processes tab: each step of the toolkit's process model checked against the app's model at the
// same commit, from its units (model/units.ts, no mxcli, nothing from the running app). A screen step is built
// when its page is in the app, planned when it isn't, and differs when it is but the lane's user role can't open
// it or a microflow it names is missing; a system step by its microflows the same way. Per user role, the pages
// it may open that sit on no step. Pure over plain maps, so the tests hand it plain objects.

import type { ProcLane, ProcProcess, ProcStep, RoleReach } from '../../shared/processes.js';
import { shortName } from '../../shared/processes.js';

/** What the overlay needs to know of the app at a commit. */
export interface AppFacts {
  /** Every page's qualified name → the module roles allowed to open it. */
  pages: Map<string, string[]>;
  /** Every microflow's and nanoflow's qualified name → its allowed module roles (empty: none set, or not read: only the flows steps name are read). */
  flows: Map<string, string[]>;
  /** Every user role → its module roles. */
  userRoles: Map<string, string[]>;
  /** Marketplace (add-on) modules: their pages don't count as unplaced. */
  addons: Set<string>;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, '');
const MAX_UNPLACED = 60;
const REGEX_SPECIAL = /[.+?^${}()|[\]\\]/g;

/** A name with * in it (a model may write SUB_Agent_Tool_*): a pattern over short names. */
export function patternOf(name: string): RegExp | undefined {
  if (!name.includes('*')) return undefined;
  const body = shortName(name)
    .split('*')
    .map((part) => part.replace(REGEX_SPECIAL, (c) => `\\${c}`))
    .join('.*');
  return new RegExp(`^${body}$`);
}

/** A document by the name a model uses: its qualified name, else a unique short name, else (a pattern) the first match. */
function finder(names: Iterable<string>): (name: string) => string | undefined {
  const all = [...names];
  const exact = new Set(all);
  const byShort = new Map<string, string[]>();
  for (const qn of all) byShort.set(shortName(qn), [...(byShort.get(shortName(qn)) ?? []), qn]);
  return (name) => {
    if (exact.has(name)) return name;
    const re = patternOf(name);
    if (re) return all.find((qn) => re.test(shortName(qn)));
    const hits = byShort.get(shortName(name)) ?? [];
    return hits.length === 1 ? hits[0] : undefined;
  };
}

/** The app's user role a lane is: by its id or label, ignoring case, spaces, - and _. */
export function matchLanes(lanes: ProcLane[], userRoles: Iterable<string>): void {
  const roles = [...userRoles];
  for (const l of lanes) {
    if (l.kind !== 'role') continue;
    const hit = roles.find((r) => norm(r) === norm(l.id)) ?? roles.find((r) => norm(r) === norm(l.label));
    if (hit) l.userRole = hit;
    else delete l.userRole;
  }
}

const can = (allowed: string[], roleModules: string[] | undefined) => !!roleModules && allowed.some((m) => roleModules.includes(m));

function judge(s: ProcStep, lane: ProcLane | undefined, app: AppFacts, findPage: (n: string) => string | undefined, findFlow: (n: string) => string | undefined): ProcStep['built'] {
  if (s.kind === 'decision' || s.kind === 'end') return { state: 'unchecked', notes: [] };
  const notes: string[] = [];
  let page: string | undefined;
  let pageThere = true;
  const roleModules = lane?.userRole ? app.userRoles.get(lane.userRole) : undefined;
  if (s.page) {
    page = findPage(s.page);
    if (!page) {
      pageThere = false;
      notes.push(`Page ${s.page} isn’t in the app yet`);
    } else if (lane?.userRole && !can(app.pages.get(page) ?? [], roleModules)) notes.push(`${lane.userRole} can’t open ${page}`);
  }
  const missing: string[] = [];
  let found = 0;
  for (const a of s.actions) {
    const qn = findFlow(a);
    if (!qn) {
      missing.push(a);
      continue;
    }
    found++;
    // A role lane's step runs its microflows as that role; a flow with no roles set is a sub-microflow, not checked.
    const allowed = app.flows.get(qn) ?? [];
    if (s.kind === 'task' && lane?.userRole && allowed.length && !can(allowed, roleModules)) notes.push(`${lane.userRole} can’t run ${qn}`);
  }
  if (missing.length) notes.push(`${missing.length === 1 ? 'Microflow' : 'Microflows'} ${missing.join(', ')} ${missing.length === 1 ? 'isn’t' : 'aren’t'} in the app${pageThere && s.page ? '' : ' yet'}`);
  const base = page ? { page } : {};
  if (!s.page && !s.actions.length) return { state: 'unchecked', notes: ['Names no page or microflow to check'], ...base };
  // Nothing of it is in the app: planned. Part of it, or all of it but not as the map says: differs.
  const nothing = (s.page ? !pageThere : true) && found === 0;
  if (nothing) return { state: 'planned', notes, ...base };
  return { state: notes.length ? 'differs' : 'built', notes, ...base };
}

/** Sets `built` on every step, `userRole` on each role lane, and answers what each user role reaches on no step. */
export function overlay(lanes: ProcLane[], processes: ProcProcess[], app: AppFacts): RoleReach[] {
  matchLanes(lanes, app.userRoles.keys());
  const byLane = new Map(lanes.map((l) => [l.id, l]));
  const findPage = finder(app.pages.keys());
  const findFlow = finder(app.flows.keys());
  const onSteps = new Set<string>();
  for (const p of processes)
    for (const s of p.steps) {
      s.built = judge(s, byLane.get(s.lane), app, findPage, findFlow);
      if (s.built?.page) onSteps.add(s.built.page);
    }
  const roles: RoleReach[] = [];
  for (const [role, modules] of app.userRoles) {
    const unplaced = [...app.pages]
      .filter(([qn, allowed]) => !onSteps.has(qn) && !app.addons.has(qn.slice(0, qn.indexOf('.'))) && can(allowed, modules))
      .map(([qn]) => qn)
      .sort()
      .slice(0, MAX_UNPLACED);
    roles.push({ role, unplaced });
  }
  return roles;
}
