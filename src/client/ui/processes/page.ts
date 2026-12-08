// The Processes tab's page (./tab.ts, loaded on first show): user-role chips, the role's processes with how much
// of each is built, the chosen process as swimlanes running down the page (a lane per role, screens on their
// wireframes, logic as rounded boxes, decisions as diamonds), and the step picked on the right: its wireframe, what
// differs from the map, who may open it and where it's used. Everything comes from GET /api/processes; the
// wireframes are the Documents page's own files (sandboxed iframes, no scripts). Nothing runs while hidden.

import './processes.css';
import type { ProcessesView, ProcLane, ProcProcess, ProcStep } from '../../../shared/processes';
import { builtCounts, processesOfLane, rowsOf } from '../../../shared/processes';
import type { TabHooks } from '../../tabs/registry';
import { store } from '../../state';
import { h } from '../dom';
import { fileUrl, openDeliverable } from '../deliverables/viewer';

type Show = 'both' | 'built' | 'planned';

const LANE_W = 232;
const ROW_H = 180;
const TOP = 40;
const NODE_W = 168;
/** A wireframe is drawn at this size, then scaled down into its box. */
const WF_W = 1280;
const WF_H = 800;

const STATE_WORDS: Record<string, string> = { built: 'Built in the app', planned: 'Planned, not built yet', differs: 'Built, but differs from the map', unchecked: 'Nothing to check' };

async function fetchView(floor: string): Promise<ProcessesView> {
  const res = await fetch(`/api/processes?floor=${encodeURIComponent(floor)}`, { credentials: 'same-origin' });
  const out = (await res.json().catch(() => ({}))) as ProcessesView & { error?: string };
  if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
  return out;
}

/** A wireframe in a sandboxed frame, scaled to `w` px wide. */
function wireframe(floor: string, path: string, w: number, title: string): HTMLElement {
  const k = w / WF_W;
  const frame = h('iframe.pcs-wf-frame', { src: fileUrl(floor, 'main', path), sandbox: '', loading: 'lazy', referrerpolicy: 'no-referrer', tabindex: '-1', title, style: `width:${WF_W}px;height:${WF_H}px;transform:scale(${k})` });
  return h('div.pcs-wf', { style: `width:${w}px;height:${Math.round(WF_H * k)}px` }, frame);
}

const stateMark = (s: ProcStep) => {
  const st = s.built?.state;
  if (!st || st === 'unchecked') return null;
  return h(`span.pcs-st.pcs-st-${st}`, { title: STATE_WORDS[st], 'aria-label': STATE_WORDS[st] }, st === 'built' ? '✓' : st === 'differs' ? '!' : '');
};

export function processesTab(container: HTMLElement): TabHooks {
  const root = h('div.pcs-page');
  container.replaceChildren(root);
  let view: ProcessesView | undefined;
  let error = '';
  let shown = false;
  let asking = 0;
  let lane: string | undefined;
  let proc: string | undefined;
  let step: string | undefined;
  let show: Show = 'both';
  let fit = true;

  async function load() {
    const floor = store.floor;
    if (!floor) return;
    const n = ++asking;
    try {
      const v = await fetchView(floor);
      if (n !== asking || floor !== store.floor) return;
      view = v;
      error = '';
    } catch (err) {
      if (n !== asking) return;
      error = (err as Error).message;
    }
    pick();
    draw();
  }

  /** Keeps the role, process and step picked when they still exist, else the first. */
  function pick() {
    if (!view) return;
    const roleLanes = view.lanes.filter((l) => l.kind === 'role');
    if (lane !== '*' && !roleLanes.some((l) => l.id === lane)) lane = roleLanes[0]?.id ?? '*';
    const procs = procsHere();
    if (!procs.some((p) => p.id === proc)) proc = procs[0]?.id;
    const p = procs.find((x) => x.id === proc);
    if (!p?.steps.some((s) => s.id === step)) step = p?.steps.find((s) => s.kind === 'task' || s.kind === 'system')?.id;
  }

  const procsHere = (): ProcProcess[] => (!view ? [] : lane === '*' || !lane ? view.processes : processesOfLane(view, lane));

  function draw() {
    if (!shown) return;
    const floor = store.floor ?? '';
    if (error) return void root.replaceChildren(h('p.pf-warn', { role: 'alert' }, `Couldn’t read the processes: ${error}`));
    if (!view) return void root.replaceChildren(h('p.pcs-wait', {}, 'Reading the processes…'));
    if (!view.processes.length) return void root.replaceChildren(emptyState(view));
    root.replaceChildren(head(view), roles(view), h('div.pcs-work', {}, list(view), canvas(view, floor), detail(view, floor)));
  }

  function head(v: ProcessesView): HTMLElement {
    const seg = h('div.pcs-seg', { role: 'group', 'aria-label': 'Which steps to show' }, ...(['both', 'built', 'planned'] as Show[]).map((s) => {
      const b = h('button', { type: 'button', class: s === show ? 'on' : '', 'aria-pressed': String(s === show) }, s === 'both' ? 'Planned + built' : s === 'built' ? 'Built only' : 'Planned only');
      b.onclick = () => ((show = s), draw());
      return b;
    }));
    const where = `Read from ${v.modelPath ?? 'the process model'} on ${v.where}${v.commit ? ` @ ${v.commit.slice(0, 7)}` : ''}.`;
    const builtLine = v.built.ok ? 'Built is read from the app’s model at the same commit.' : `Built isn’t checked: ${v.built.why}.`;
    return h(
      'div.pcs-head',
      {},
      h('div.pcs-grow', {}, h('h2', {}, 'Processes'), h('p.pf-hint', {}, `Every business process in the app, per user role: the screens on their wireframes and the logic behind them. ${where} ${builtLine}`), ...v.problems.slice(0, 3).map((p) => h('p.pcs-problem', {}, `⚠️ ${p}`)), v.problems.length > 3 ? h('p.pcs-problem', {}, `…and ${v.problems.length - 3} more about the model`) : null),
      seg,
    );
  }

  function roles(v: ProcessesView): HTMLElement {
    const chip = (id: string, label: string, sub: string, title: string) => {
      const b = h('button.pcs-role', { type: 'button', class: id === lane ? 'on' : '', 'aria-pressed': String(id === lane), title }, h('span.pcs-av', {}, label.slice(0, 1).toUpperCase()), label, h('span.pcs-n', {}, sub));
      b.onclick = () => {
        lane = id;
        proc = undefined;
        step = undefined;
        pick();
        draw();
      };
      return b;
    };
    const rl = v.lanes.filter((l) => l.kind === 'role');
    return h(
      'div.pcs-roles',
      {},
      h('span.pcs-roles-label', {}, 'Show the app as'),
      ...rl.map((l) => chip(l.id, l.label, `${processesOfLane(v, l.id).length} processes`, l.userRole ? `The app’s user role ${l.userRole}` : 'No user role in the app has this name')),
      chip('*', 'Everyone', `${v.processes.length} processes`, 'Every process'),
    );
  }

  function list(v: ProcessesView): HTMLElement {
    const laneObj = v.lanes.find((l) => l.id === lane);
    const items = procsHere().map((p) => {
      const c = builtCounts(p);
      const pins = p.steps.reduce((a, s) => a + s.pins, 0);
      const b = h(
        'button.pcs-proc',
        { type: 'button', class: p.id === proc ? 'on' : '', 'aria-current': p.id === proc ? 'true' : 'false' },
        h('span.pcs-proc-t', {}, p.title),
        h('span.pcs-proc-m', {}, v.built.ok ? `${c.built}/${c.total} steps built` : `${c.total} steps`, c.differs ? h('span.pcs-badge.pcs-b-warn', {}, `${c.differs} differs`) : null, pins ? h('span.pcs-badge.pcs-b-q', { title: 'Open questions and assumptions pinned here' }, `${pins} ?`) : null),
        v.built.ok && c.total ? h('span.pcs-bar', {}, h('i', { style: `width:${Math.round((c.built / c.total) * 100)}%` })) : null,
      );
      b.onclick = () => {
        proc = p.id;
        step = undefined;
        pick();
        draw();
      };
      return b;
    });
    const reach = laneObj?.userRole ? v.roles.find((r) => r.role === laneObj.userRole) : undefined;
    return h(
      'aside.pcs-list',
      { 'aria-label': 'Processes' },
      h('h3', {}, laneObj ? `${laneObj.label}’s processes` : 'All processes'),
      ...items,
      reach?.unplaced.length ? h('div.pcs-unplaced', {}, h('h3', {}, 'Not in a process yet'), h('p.pf-hint', {}, `Pages ${reach.role} may open that no step names:`), h('ul', {}, ...reach.unplaced.slice(0, 12).map((qn) => h('li', {}, h('code', {}, qn)))), reach.unplaced.length > 12 ? h('p.pf-hint', {}, `…and ${reach.unplaced.length - 12} more`) : null) : null,
    );
  }

  const visible = (s: ProcStep) => show === 'both' || s.kind === 'decision' || s.kind === 'end' || (show === 'built' ? s.built?.state !== 'planned' : s.built?.state !== 'built');

  function canvas(v: ProcessesView, floor: string): HTMLElement {
    const p = v.processes.find((x) => x.id === proc);
    const wrap = h('div.pcs-canvaswrap');
    if (!p) return wrap;
    const lanesUsed = v.lanes.filter((l) => p.steps.some((s) => s.lane === l.id));
    const laneIx = new Map(lanesUsed.map((l, i) => [l.id, i]));
    const rows = rowsOf(p);
    const maxRow = Math.max(0, ...rows.values());
    const W = lanesUsed.length * LANE_W;
    const H = TOP + (maxRow + 1) * ROW_H + 10;
    const size = (s: ProcStep): [number, number] => (s.kind === 'task' ? [NODE_W, 150] : s.kind === 'system' ? [NODE_W, 58] : s.kind === 'decision' ? [NODE_W, 74] : [34, 34]);
    const pos = (s: ProcStep) => {
      const [w, hh] = size(s);
      const cx = laneIx.get(s.lane)! * LANE_W + LANE_W / 2;
      const cy = TOP + rows.get(s.id)! * ROW_H + ROW_H / 2;
      return { x: cx - w / 2, y: cy - hh / 2, w, h: hh, cx };
    };
    const c = h('div.pcs-canvas', { style: `width:${W}px;height:${H}px` });
    lanesUsed.forEach((l, i) => {
      c.append(h(`div.pcs-lane${i % 2 ? '.alt' : ''}`, { style: `left:${i * LANE_W}px;width:${LANE_W}px;height:${H}px` }), h('div.pcs-lanehead', { style: `left:${i * LANE_W}px;width:${LANE_W}px;height:${TOP}px`, title: laneTitle(l) }, l.label, h('small', {}, l.kind === 'role' ? 'screens' : l.kind)));
    });
    // Edges, under the steps.
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'pcs-edges');
    svg.setAttribute('width', String(W));
    svg.setAttribute('height', String(H));
    svg.innerHTML = '<defs><marker id="pcs-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z"/></marker></defs>';
    const byId = new Map(p.steps.map((s) => [s.id, s]));
    for (const a of p.steps) {
      if (!visible(a)) continue;
      for (const n of a.next) {
        const b = byId.get(n.to);
        if (!b || !visible(b)) continue;
        const pa = pos(a);
        const pb = pos(b);
        const x1 = pa.cx;
        const y1 = pa.y + pa.h;
        const x2 = pb.cx;
        const y2 = pb.y;
        const path = document.createElementNS(NS, 'path');
        let d: string;
        if (y2 <= y1) {
          // A loop back: round the right of the lane.
          const xr = Math.max(pa.x + pa.w, pb.x + pb.w) + 18;
          d = `M${x1},${y1} L${x1},${y1 + 12} L${xr},${y1 + 12} L${xr},${y2 - 12} L${x2},${y2 - 12} L${x2},${y2 - 6}`;
          path.setAttribute('class', 'loop');
        } else if (Math.abs(x1 - x2) < 2) d = `M${x1},${y1} L${x2},${y2 - 6}`;
        else {
          const my = y2 - Math.min(22, (y2 - y1) / 2);
          const sx = Math.sign(x2 - x1);
          d = `M${x1},${y1} L${x1},${my - 8} Q${x1},${my} ${x1 + sx * 8},${my} L${x2 - sx * 8},${my} Q${x2},${my} ${x2},${my + 8} L${x2},${y2 - 6}`;
        }
        if (a.built?.state === 'planned' || b.built?.state === 'planned') path.classList.add('planned');
        path.setAttribute('d', d);
        path.setAttribute('marker-end', 'url(#pcs-arr)');
        svg.append(path);
        if (n.label) {
          const t = document.createElementNS(NS, 'text');
          const straight = Math.abs(x1 - x2) < 2;
          t.setAttribute('x', String(straight ? x1 + 6 : (x1 + x2) / 2));
          t.setAttribute('y', String(straight ? (y1 + y2) / 2 + 4 : y2 - Math.min(22, (y2 - y1) / 2) - 5));
          t.setAttribute('text-anchor', straight ? 'start' : 'middle');
          t.textContent = n.label;
          svg.append(t);
        }
      }
    }
    c.append(svg);
    for (const s of p.steps) {
      if (!visible(s)) continue;
      const P = pos(s);
      const sel = s.id === step;
      const st = s.built?.state;
      const cls = `${sel ? '.sel' : ''}${st === 'planned' ? '.planned' : ''}`;
      const marks = [stateMark(s), s.pins ? h('span.pcs-qpin', { title: `${s.pins} open question${s.pins === 1 ? '' : 's'} or assumption${s.pins === 1 ? '' : 's'}` }, '?') : null];
      const away = s.next.filter((n) => n.process).map((n) => v.processes.find((x) => x.id === n.process)?.title ?? n.process!);
      let node: HTMLElement;
      if (s.kind === 'task') {
        node = h(
          `button.pcs-node.pcs-screen${cls}`,
          { type: 'button', style: `left:${P.x}px;top:${P.y}px`, 'aria-pressed': String(sel), title: s.title },
          ...marks,
          s.wireframe ? wireframe(floor, s.wireframe, NODE_W - 2, `Wireframe of ${s.page ?? s.title}`) : h('div.pcs-nowf', {}, s.wireframeMissing ? `No wireframe: ${s.wireframeMissing}` : 'No wireframe yet'),
          h('span.pcs-cap', {}, s.title),
          s.page ? h('span.pcs-sub', {}, s.built?.page ?? s.page) : null,
        );
      } else if (s.kind === 'system') {
        node = h(`button.pcs-node.pcs-logic${cls}`, { type: 'button', style: `left:${P.x}px;top:${P.y}px`, 'aria-pressed': String(sel), title: s.does ?? s.title }, ...marks, h('span.pcs-ic', {}, 'ƒ'), h('span.pcs-lt', {}, h('b', {}, s.title), s.actions[0] ? h('small', {}, s.actions[0]) : null));
      } else if (s.kind === 'decision') {
        node = h('div.pcs-node.pcs-dec', { style: `left:${P.x}px;top:${P.y}px` }, h('span.pcs-dia'), h('span.pcs-dt', {}, s.title));
      } else node = h('div.pcs-node.pcs-end', { style: `left:${P.x}px;top:${P.y}px`, title: 'End' });
      if (s.kind === 'task' || s.kind === 'system')
        node.onclick = () => {
          step = s.id;
          draw();
        };
      c.append(node);
      if (away.length) c.append(h('div.pcs-away', { style: `left:${P.x}px;top:${P.y + P.h + 4}px;width:${P.w}px` }, `continues in ${away.join(', ')}`));
    }
    const box = h('div.pcs-canvasbox', {}, c);
    const fitBtn = h('div.pcs-seg.pcs-zoom', { role: 'group', 'aria-label': 'Zoom' }, ...[true, false].map((f) => {
      const b = h('button', { type: 'button', class: f === fit ? 'on' : '', 'aria-pressed': String(f === fit) }, f ? 'Fit' : '100%');
      b.onclick = () => ((fit = f), draw());
      return b;
    }));
    const c0 = builtCounts(p);
    const mapPath = v.modelPath?.replace(/process-model\.json$/, 'process-map.html');
    const mapBtn = mapPath ? h('button.btn.small', { type: 'button', title: 'The process map document this flow comes from' }, '📄 Process map') : null;
    if (mapBtn && mapPath) mapBtn.onclick = () => openDeliverable(floor, { path: mapPath, where: [{ src: 'main', label: 'main' }] }, undefined, undefined, `#/${encodeURIComponent(p.id)}`);
    wrap.append(
      h('div.pcs-ctool', {}, h('h3', {}, p.title), v.built.ok ? h('span.pcs-badge.pcs-b-ok', {}, `${c0.built}/${c0.total} built`) : null, c0.differs ? h('span.pcs-badge.pcs-b-warn', {}, `${c0.differs} differs`) : null, h('span.pcs-grow'), fitBtn, mapBtn),
      ...(p.summary ? [h('p.pcs-summary', {}, p.summary)] : []),
      box,
      legend(),
    );
    // Fit the lanes into the width once the box is in the page.
    requestAnimationFrame(() => {
      const avail = wrap.clientWidth - 32;
      const k = fit && avail > 0 ? Math.min(1, avail / W) : 1;
      c.style.transform = `scale(${k})`;
      box.style.width = `${W * k}px`;
      box.style.height = `${H * k}px`;
    });
    return wrap;
  }

  const laneTitle = (l: ProcLane) => (l.kind !== 'role' ? `${l.label}: ${l.kind}` : l.userRole ? `${l.label}: the app’s user role ${l.userRole}` : `${l.label}: no user role in the app has this name, so who can open what isn’t checked`);

  const legend = () =>
    h(
      'div.pcs-legend',
      {},
      h('span', {}, h('i.pcs-st.pcs-st-built'), 'Built in the app'),
      h('span', {}, h('i.pcs-st.pcs-st-planned'), 'Planned, not built yet'),
      h('span', {}, h('i.pcs-st.pcs-st-differs'), 'Built, but differs from the map'),
      h('span', {}, h('i.pcs-qpin'), 'Open question or assumption'),
      h('span', {}, '▭ screen · ⬭ logic · ◇ decision'),
    );

  function detail(v: ProcessesView, floor: string): HTMLElement {
    const p = v.processes.find((x) => x.id === proc);
    const s = p?.steps.find((x) => x.id === step);
    if (!p || !s) return h('aside.pcs-detail', {}, h('p.pf-hint', { style: 'padding:16px' }, 'Pick a step to see it here.'));
    const l = v.lanes.find((x) => x.id === s.lane);
    const st = s.built?.state;
    const badge = !v.built.ok || !st || st === 'unchecked' ? null : h(`span.pcs-badge.pcs-b-${st === 'built' ? 'ok' : st === 'differs' ? 'warn' : 'plan'}`, {}, STATE_WORDS[st]);
    const usedIn = v.processes.filter((x) => x.steps.some((y) => (s.page && y.page === s.page) || y.id === s.id));
    const sections: (HTMLElement | null)[] = [];
    if (s.kind === 'task') {
      const big = s.wireframe ? wireframe(floor, s.wireframe, 326, `Wireframe of ${s.page ?? s.title}`) : h('p.pf-hint', {}, s.wireframeMissing ? `No wireframe: ${s.wireframeMissing}` : 'No wireframe for this screen yet.');
      const open = s.wireframe ? h('button.btn.small', { type: 'button' }, 'Open full size') : null;
      if (open && s.wireframe) open.onclick = () => openDeliverable(floor, { path: s.wireframe!, where: [{ src: 'main', label: 'main' }] });
      sections.push(h('section', {}, h('h4', {}, 'Wireframe'), big, h('div.pcs-row', {}, s.wireframe ? h('code.pcs-path', {}, s.wireframe) : null, h('span.pcs-grow'), open)));
    }
    if (s.built?.notes.length && st !== 'unchecked') sections.push(h('section', {}, h('h4', {}, st === 'planned' ? 'Not built yet' : 'Differs from the map'), ...s.built.notes.map((n) => h('p.pcs-note', {}, n))));
    const rows: [string, string | HTMLElement | null][] = [
      ['Lane', l ? `${l.label}${l.userRole ? ` (user role ${l.userRole})` : ''}` : s.lane],
      ['Page', s.built?.page ?? s.page ?? null],
      ['Microflows', s.actions.length ? s.actions.join(', ') : null],
      ['Does', s.does ?? null],
      ['Status', s.status ?? null],
      ['Use cases', s.useCases.length ? s.useCases.join(', ') : null],
      ['Used in', usedIn.length > 1 ? usedIn.map((x) => x.title).join(', ') : null],
    ];
    sections.push(h('section', {}, h('h4', {}, 'In the app'), h('dl.pcs-kv', {}, ...rows.filter(([, val]) => val).flatMap(([k, val]) => [h('dt', {}, k), h('dd', {}, val!)]))));
    if (s.pins) sections.push(h('section', {}, h('h4', {}, 'Open questions'), h('p', {}, `${s.pins} open question${s.pins === 1 ? '' : 's'} or assumption${s.pins === 1 ? '' : 's'} pinned here. They are on the process map and as cards in Needs you.`)));
    const model = s.built?.page ?? (s.kind === 'system' ? s.actions[0] : undefined);
    if (model) {
      const go = h('a.btn.small', { href: modelHref(model, s.built?.page ? 'page' : 'microflow') }, '📐 Open in the Model tab');
      sections.push(h('div.pcs-row.pcs-actions', {}, go));
    }
    return h('aside.pcs-detail', { 'aria-label': 'Step' }, h('div.pcs-dh', {}, h('small', {}, s.kind === 'task' ? 'Screen' : 'Logic'), h('div.pcs-row', {}, h('h3.pcs-grow', {}, s.title), badge)), ...sections);
  }

  /** The Model tab on that document (the page reads &doc= and &type= when it opens). */
  const modelHref = (qn: string, type: 'page' | 'microflow') => {
    const q = new URLSearchParams(location.search);
    q.set('tab', 'model');
    q.set('doc', qn);
    q.set('type', type);
    return `?${q}`;
  };

  function emptyState(v: ProcessesView): HTMLElement {
    return h(
      'div.pcs-empty',
      {},
      h('h2', {}, 'Processes'),
      h('p', {}, v.modelPath ? `The process model ${v.modelPath} has no processes the tab can draw.` : 'This project has no process map yet.'),
      h('p.pf-hint', {}, 'The tab draws the toolkit’s process map: design/process-model.json, which the Chief Analyst writes at Stage 2 close (its skills/process-map.md) and the Lead Designer completes with wireframes at Stage 3. Each step is then checked against the app.'),
      ...v.problems.slice(0, 5).map((p) => h('p.pcs-problem', {}, `⚠️ ${p}`)),
    );
  }

  return {
    show: () => {
      shown = true;
      draw();
      void load();
    },
    hide: () => {
      shown = false;
    },
    refresh: () => void load(),
  };
}
