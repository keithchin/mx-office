// 🔀 The Processes tab (Project Management, beside the Design gallery): every business process of the app,
// per user role, with each screen step's wireframe and whether the step is built. The processes come from the
// toolkit's process map model (`design/process-model.json`, schema process-model/1, its skills/process-map.md);
// wireframes are matched to pages by the toolkit's own rule (data-mx-page, then design/wireframes/PAGE-MAP.tsv,
// then the file name); "built" is worked out from the app's model at the same commit (server/processes/built.ts).
// The office only reads: it never runs the toolkit's process-map.js and never writes to the project.
//
// Everything in this file is pure, so the server and the tests share it.

import type { Pin } from './process-map.js';

/** Where the model is, in a project's layout (the flat one first, as the deliverables scan finds the map). */
export const PROCESS_MODEL_GLOBS = ['design/process-model.json', 'analysis/*/design/process-model.json'] as const;
const MODEL_RE = /^(?:analysis\/[^/]+\/)?design\/process-model\.json$/;
export const isProcessModelPath = (p: string): boolean => MODEL_RE.test(p);

export type LaneKind = 'role' | 'system' | 'scheduled' | 'external';
export type StepKind = 'task' | 'system' | 'decision' | 'end';
/** A step against the app: in it, not yet, in it but not as the map says, or nothing to check (a decision, an end, a step naming nothing). */
export type BuiltState = 'built' | 'planned' | 'differs' | 'unchecked';

export interface ProcLane {
  id: string;
  label: string;
  kind: LaneKind;
  /** The app's user role this lane is (a role lane only), when one matches; set by the built overlay. */
  userRole?: string;
}

export interface ProcNext {
  to: string;
  label?: string;
  /** `to` is a step of another process ("continues in"). */
  process?: string;
}

export interface ProcStep {
  id: string;
  lane: string;
  kind: StepKind;
  title: string;
  /** The screen, as the model names it (Module.Page or the page's short name). */
  page?: string;
  /** The wireframe the page resolved to: its path in the repository. */
  wireframe?: string;
  /** A recorded reason the page has no wireframe (the model's `wireframeMissing`). */
  wireframeMissing?: string;
  /** Microflows (and nanoflows) the step runs. */
  actions: string[];
  /** What the system does, in words. */
  does?: string;
  /** The record's status at this step. */
  status?: string;
  useCases: string[];
  /** The model's column, when set (the tab lays the rest out from `next`). */
  col?: number;
  next: ProcNext[];
  /** Open questions and assumptions pinned to this step. */
  pins: number;
  /** Set by the built overlay. */
  built?: { state: BuiltState; notes: string[]; page?: string };
}

export interface ProcProcess {
  id: string;
  title: string;
  summary?: string;
  steps: ProcStep[];
}

/** What a user role reaches in the app that sits on no step of any process (pages it may open). */
export interface RoleReach {
  role: string;
  /** Pages the role may open that no step names. */
  unplaced: string[];
}

export interface ProcessesView {
  /** The commit everything was read at (absent for a folder read as it is). */
  commit?: string;
  /** Where it was read: origin's default branch, a local branch, or the folder. */
  where: string;
  /** The model's path in the repository, when there is one. */
  modelPath?: string;
  app?: string;
  lanes: ProcLane[];
  processes: ProcProcess[];
  standalone: { useCase?: string; reason?: string }[];
  /** Every pinned question and assumption, as the decision cards' link reads them. */
  pins: Pin[];
  /** Per user role of the app: what it reaches on no step. Empty when the model couldn't be read. */
  roles: RoleReach[];
  /** Whether "built" could be worked out, and if not, why (shown once). */
  built: { ok: true } | { ok: false; why: string };
  /** Things in the model the tab couldn't use, in words (each at most once). */
  problems: string[];
}

// ---------- wireframes ----------

export interface WireframeFile {
  /** Its path in the repository, e.g. design/wireframes/order-new-edit.html. */
  path: string;
  /** The start of its HTML (enough for the <html> and <body> tags). */
  head: string;
}

export interface WireframeIndex {
  /** The wireframe a page name resolves to (its repository path), or undefined. */
  resolve(page: string | undefined): string | undefined;
  /** Every wireframe's key (data-mx-page or file stem) → path. */
  keys: Map<string, string>;
  warnings: string[];
}

const attr = (tag: string, name: string): string => {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return m ? m[1] : '';
};
const baseOf = (p: string) => p.slice(p.lastIndexOf('/') + 1);
const stemOf = (p: string) => baseOf(p).replace(/\.html$/i, '');
export const shortName = (x: string): string => String(x).split('.').pop() ?? x;

/**
 * The toolkit's page → wireframe rule (project-bin/process-map.js): a wireframe's key is its data-mx-page
 * (on <body> or <html>), else its file stem; PAGE-MAP.tsv rows (short name <TAB> file) place wireframes with no
 * data-mx-page and beat a key that is only a stem; a page resolves by PAGE-MAP, its exact key, a short name, then
 * the short name of what was asked.
 */
export function wireframeIndex(files: readonly WireframeFile[], pageMapTsv?: string): WireframeIndex {
  const wf = new Map<string, string>(); // key -> path
  const strong = new Set<string>();
  const short = new Map<string, string>(); // short name -> key
  const mapped = new Map<string, string>(); // PAGE-MAP name -> key
  const warnings: string[] = [];
  for (const f of files) {
    const bodyTag = (f.head.match(/<body\b[^>]*>/i) ?? [''])[0];
    const htmlTag = (f.head.match(/<html\b[^>]*>/i) ?? [''])[0];
    const stem = stemOf(f.path);
    const named = attr(bodyTag, 'data-mx-page') || attr(htmlTag, 'data-mx-page');
    const key = named || stem;
    const sh = key.includes('.') ? shortName(key) : key;
    wf.set(key, f.path);
    short.set(sh, key);
    if (named) strong.add(sh);
    if (!short.has(stem)) short.set(stem, key);
  }
  if (pageMapTsv) {
    const byBase = new Map<string, string>();
    for (const [key, p] of wf) byBase.set(stemOf(p), key);
    for (const line of pageMapTsv.split(/\r?\n/)) {
      const c = line.split('\t').map((x) => x.trim());
      if (c.length < 2 || !c[0] || c[0].startsWith('#')) continue;
      const k = byBase.get(stemOf(c[1]));
      if (!k) {
        warnings.push(`PAGE-MAP.tsv names ${c[1]} for ${c[0]}, which is not a wireframe`);
        continue;
      }
      for (const nm of [c[0], shortName(c[0])]) if (!strong.has(nm)) (short.set(nm, k), mapped.set(nm, k));
    }
  }
  const keyOf = (p: string): string | undefined => mapped.get(p) ?? (wf.has(p) ? p : undefined) ?? short.get(p) ?? short.get(shortName(p));
  return {
    resolve: (p) => {
      if (!p) return undefined;
      const k = keyOf(p);
      return k ? wf.get(k) : undefined;
    },
    keys: wf,
    warnings,
  };
}

// ---------- the model ----------

const LANE_KINDS: readonly LaneKind[] = ['role', 'system', 'scheduled', 'external'];
const STEP_KINDS: readonly StepKind[] = ['task', 'system', 'decision', 'end'];
const MAX_PROCESSES = 200;
const MAX_STEPS = 80;
const MAX_TEXT = 400;

const txt = (v: unknown, max = MAX_TEXT): string | undefined => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : undefined);
const txts = (v: unknown, max = 40): string[] => (Array.isArray(v) ? v.map((x) => txt(x, 200)).filter((x): x is string => !!x).slice(0, max) : []);
const obj = (v: unknown): Record<string, unknown> | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

export interface ParsedModel {
  app?: string;
  lanes: ProcLane[];
  processes: ProcProcess[];
  standalone: { useCase?: string; reason?: string }[];
  /** `ignorePages`: wireframes that are sketches, not screens. */
  ignorePages: string[];
  /** The model's own `wireframes` folder, when it names one. */
  wireframes?: string;
  problems: string[];
}

/**
 * The parts of a process-model/1 the tab draws, read leniently: an unknown key is ignored, a broken lane, step or
 * edge is left out with one line under problems, never a throw. Kinds default as the toolkit defaults them (a step
 * with a page or in a role lane is a task, else a system step).
 */
export function parseProcessModel(raw: unknown, wireframes?: WireframeIndex): ParsedModel {
  const problems: string[] = [];
  const say = (m: string) => {
    if (problems.length < 50 && !problems.includes(m)) problems.push(m);
  };
  const m = obj(raw);
  if (!m) return { lanes: [], processes: [], standalone: [], ignorePages: [], problems: ['The process model is not a JSON object'] };
  if (m.schema !== undefined && m.schema !== 'process-model/1') say(`The process model says schema ${String(m.schema)}; the tab reads process-model/1`);
  const lanes: ProcLane[] = [];
  for (const l of Array.isArray(m.lanes) ? m.lanes : []) {
    const o = obj(l);
    const id = txt(o?.id, 80);
    if (!o || !id) {
      say('A lane has no id');
      continue;
    }
    if (lanes.some((x) => x.id === id)) {
      say(`Lane ${id} is listed twice`);
      continue;
    }
    const kind = LANE_KINDS.includes(o.kind as LaneKind) ? (o.kind as LaneKind) : 'role';
    lanes.push({ id, label: txt(o.label, 80) ?? id, kind });
  }
  const laneKind = new Map(lanes.map((l) => [l.id, l.kind]));
  const processes: ProcProcess[] = [];
  const stepProcess = new Map<string, string>();
  const procs = Array.isArray(m.processes) ? m.processes : [];
  if (procs.length > MAX_PROCESSES) say(`Only the first ${MAX_PROCESSES} processes are shown`);
  for (const p of procs.slice(0, MAX_PROCESSES)) {
    const o = obj(p);
    const id = txt(o?.id, 80);
    if (!o || !id) {
      say('A process has no id');
      continue;
    }
    const steps: ProcStep[] = [];
    const list = Array.isArray(o.steps) ? o.steps : [];
    if (list.length > MAX_STEPS) say(`${id}: only the first ${MAX_STEPS} steps are shown`);
    for (const s of list.slice(0, MAX_STEPS)) {
      const so = obj(s);
      const sid = txt(so?.id, 80);
      if (!so || !sid) {
        say(`${id}: a step has no id`);
        continue;
      }
      if (stepProcess.has(sid)) {
        say(`Step ${sid} is listed twice`);
        continue;
      }
      let lane = txt(so.lane, 80) ?? '';
      if (!laneKind.has(lane)) {
        say(`${sid}: lane ${lane || '(none)'} is not one of the model's lanes`);
        lane = lanes[0]?.id ?? '';
      }
      const page = txt(so.page, 200);
      const kind: StepKind = STEP_KINDS.includes(so.kind as StepKind) ? (so.kind as StepKind) : page || laneKind.get(lane) === 'role' ? 'task' : 'system';
      const next: ProcNext[] = [];
      for (const n of Array.isArray(so.next) ? so.next : []) {
        if (typeof n === 'string' && n.trim()) next.push({ to: n.trim().slice(0, 80) });
        else {
          const no = obj(n);
          const to = txt(no?.to, 80);
          if (to) next.push({ to, ...(txt(no?.label, 80) ? { label: txt(no?.label, 80) } : {}) });
        }
      }
      const col = typeof so.col === 'number' && Number.isFinite(so.col) && so.col >= 0 && so.col < 500 ? Math.floor(so.col) : undefined;
      const wireframe = page ? wireframes?.resolve(page) : undefined;
      const missing = txt(so.wireframeMissing, 200);
      steps.push({
        id: sid,
        lane,
        kind,
        title: txt(so.title, 200) ?? sid,
        ...(page ? { page } : {}),
        ...(wireframe ? { wireframe } : {}),
        ...(missing ? { wireframeMissing: missing } : {}),
        actions: txts(so.actions),
        ...(txt(so.does) ? { does: txt(so.does) } : {}),
        ...(txt(so.status, 80) ? { status: txt(so.status, 80) } : {}),
        useCases: txts(so.useCases),
        ...(col !== undefined ? { col } : {}),
        next,
        pins: 0,
      });
      stepProcess.set(sid, id);
    }
    processes.push({ id, title: txt(o.title, 200) ?? id, ...(txt(o.summary) ? { summary: txt(o.summary) } : {}), steps });
  }
  // Edges: into this process, into another ("continues in"), or nowhere (dropped, said once).
  for (const p of processes) {
    for (const s of p.steps) {
      s.next = s.next.filter((n) => {
        const other = stepProcess.get(n.to);
        if (!other) {
          say(`${s.id}: next step ${n.to} is not in the model`);
          return false;
        }
        if (other !== p.id) n.process = other;
        return true;
      });
      if (s.page && !s.wireframe && !s.wireframeMissing && wireframes && wireframes.keys.size) say(`${s.id}: page ${s.page} has no wireframe`);
    }
  }
  const standalone = (Array.isArray(m.standalone) ? m.standalone : [])
    .map((x) => obj(x))
    .filter((x): x is Record<string, unknown> => !!x)
    .slice(0, 200)
    .map((x) => ({ ...(txt(x.useCase, 120) ? { useCase: txt(x.useCase, 120) } : {}), ...(txt(x.reason) ? { reason: txt(x.reason) } : {}) }));
  return {
    ...(txt(m.app, 120) ? { app: txt(m.app, 120) } : {}),
    lanes,
    processes,
    standalone,
    ignorePages: txts(m.ignorePages, 500),
    ...(txt(m.wireframes, 300) ? { wireframes: txt(m.wireframes, 300) } : {}),
    problems,
  };
}

/** The wireframes folder for a model at `modelPath` (beside it, unless the model names one relative to the repository root). */
export function wireframesDirOf(modelPath: string, named?: string): string {
  if (named) return named.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  return `${modelPath.slice(0, modelPath.lastIndexOf('/'))}/wireframes`;
}

/** Counts each step's pins (the decision cards' pins, by step id). */
export function countPins(processes: ProcProcess[], pins: readonly Pin[]): void {
  const by = new Map<string, number>();
  for (const p of pins) for (const pl of p.places) if (pl.step) by.set(pl.step, (by.get(pl.step) ?? 0) + 1);
  for (const pr of processes) for (const s of pr.steps) s.pins = by.get(s.id) ?? 0;
}

// ---------- reading for the tab ----------

/** The processes a lane label belongs to: those with at least one step in the lane. */
export const processesOfLane = (v: Pick<ProcessesView, 'processes'>, lane: string): ProcProcess[] => v.processes.filter((p) => p.steps.some((s) => s.lane === lane));

/** Steps that can be built (a screen or logic), for the "n/m built" counts. */
export const checkable = (p: ProcProcess): ProcStep[] => p.steps.filter((s) => s.kind === 'task' || s.kind === 'system');

export function builtCounts(p: ProcProcess): { built: number; differs: number; planned: number; total: number } {
  const c = { built: 0, differs: 0, planned: 0, total: 0 };
  for (const s of checkable(p)) {
    c.total++;
    const st = s.built?.state;
    if (st === 'built') c.built++;
    else if (st === 'differs') (c.built++, c.differs++);
    else if (st === 'planned') c.planned++;
  }
  return c;
}

/**
 * Rows for a process's steps, top to bottom: the model's `col` where set, else one more than the furthest step
 * pointing at it (in the same process), so a flow reads downwards. Loops back are ignored for the layout.
 */
export function rowsOf(p: ProcProcess): Map<string, number> {
  const rows = new Map<string, number>();
  const ids = new Set(p.steps.map((s) => s.id));
  const incoming = new Map<string, string[]>();
  for (const s of p.steps) for (const n of s.next) if (ids.has(n.to)) incoming.set(n.to, [...(incoming.get(n.to) ?? []), s.id]);
  const order = new Map(p.steps.map((s, i) => [s.id, i]));
  const visit = (id: string, seen: Set<string>): number => {
    const known = rows.get(id);
    if (known !== undefined) return known;
    const s = p.steps[order.get(id)!];
    if (s.col !== undefined) return rows.set(id, s.col), s.col;
    seen.add(id);
    let r = 0;
    // A step pointing here from later in the list is a loop back unless nothing earlier does.
    for (const from of incoming.get(id) ?? []) if (!seen.has(from) && order.get(from)! < order.get(id)!) r = Math.max(r, visit(from, seen) + 1);
    seen.delete(id);
    rows.set(id, r);
    return r;
  };
  for (const s of p.steps) visit(s.id, new Set());
  // Two steps in one lane and row: push the later one down.
  const taken = new Set<string>();
  for (const s of [...p.steps].sort((a, b) => rows.get(a.id)! - rows.get(b.id)! || order.get(a.id)! - order.get(b.id)!)) {
    let r = rows.get(s.id)!;
    while (taken.has(`${s.lane}\0${r}`)) r++;
    taken.add(`${s.lane}\0${r}`);
    rows.set(s.id, r);
  }
  return rows;
}
