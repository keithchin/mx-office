// The Processes tab (src/client/ui/processes/) in headless Chromium with every client stylesheet: registered between
// the Design gallery and Standup, nothing of it in lite.ts; the role chips, a role's processes with how much is built,
// the swimlanes with each screen on its wireframe (a sandboxed frame of the Documents file), the step's detail with
// what differs, a role switch, Built only, the empty state, and phone width without a horizontal scroll.
// PROCESSES_SHOTS=<folder> saves screenshots. A neutral example app.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { findChrome } from '../scripts/perf/pages.mjs';
import type { ProcessesView } from '../src/shared/processes.js';

const root = path.join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');
function sheets(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(path.join(root, dir)).sort()) {
    const p = path.join(dir, e);
    if (statSync(path.join(root, p)).isDirectory()) out.push(...sheets(p));
    else if (p.endsWith('.css')) out.push(p);
  }
  return out;
}

const step = (id: string, lane: string, kind: 'task' | 'system' | 'decision' | 'end', extra: Record<string, unknown> = {}) => ({ id, lane, kind, title: id, actions: [], useCases: [], next: [], pins: 0, ...extra });
const VIEW: ProcessesView = {
  commit: 'abcdef1234567890abcdef1234567890abcdef12',
  where: 'main',
  modelPath: 'design/process-model.json',
  app: 'Visitor Registration',
  lanes: [
    { id: 'host', label: 'Host', kind: 'role', userRole: 'Host' },
    { id: 'desk', label: 'Reception', kind: 'role', userRole: 'Reception' },
    { id: 'sys', label: 'System', kind: 'system' },
  ],
  processes: [
    {
      id: 'register',
      title: 'Register a visit',
      summary: 'A host registers a visitor; reception checks them in.',
      steps: [
        step('r1', 'host', 'task', { title: 'New visit', page: 'Visits.Visit_New', wireframe: 'design/wireframes/visit-new.html', actions: ['ACT_Visit_Save'], next: [{ to: 'r2' }], built: { state: 'built', notes: [], page: 'Visits.Visit_New' } }),
        step('r2', 'sys', 'system', { title: 'Mail the visitor', actions: ['SUB_Visit_Notify'], next: [{ to: 'r3' }], built: { state: 'built', notes: [] } }),
        step('r3', 'desk', 'decision', { title: 'Arrived?', next: [{ to: 'r4', label: 'yes' }, { to: 'r5', label: 'no' }] }),
        step('r4', 'desk', 'task', { title: 'Check in', page: 'Visits.Desk_CheckIn', wireframe: 'design/wireframes/desk-checkin.html', pins: 2, built: { state: 'differs', notes: ['Reception can’t open Visits.Desk_CheckIn'], page: 'Visits.Desk_CheckIn' } }),
        step('r5', 'desk', 'end'),
      ],
    },
    { id: 'badge', title: 'Print a badge', steps: [step('b1', 'desk', 'task', { title: 'Print badge', page: 'Badge_Print', built: { state: 'planned', notes: ['Page Badge_Print isn’t in the app yet'] } })] },
  ],
  standalone: [],
  pins: [],
  roles: [
    { role: 'Host', unplaced: ['Visits.Host_Settings'] },
    { role: 'Reception', unplaced: [] },
  ],
  built: { ok: true },
  problems: [],
};
const EMPTY: ProcessesView = { where: 'main', lanes: [], processes: [], standalone: [], pins: [], roles: [], built: { ok: false, why: 'No process model' }, problems: [] };

test('the tab is registered between the Design gallery and Standup, nothing of it in lite.ts', () => {
  assert.match(read('src/client/tabs/index.ts'), /ui\/processes\/tab/);
  assert.match(read('src/client/ui/processes/tab.ts'), /order: 28/);
  assert.doesNotMatch(read('src/client/lite.ts'), /processes/);
});

const chrome = findChrome();
test('in a browser: roles, processes, swimlanes on wireframes, the step, Built only, empty, phone width', { skip: chrome ? false : 'no Chromium here' }, async () => {
  const out = await build({
    stdin: { contents: `import { store } from '../../state'; import { processesTab } from './page'; store.floor = 'demo'; window.T = processesTab(document.getElementById('host')); window.T.show();`, resolveDir: path.join(root, 'src/client/ui/processes'), loader: 'ts' },
    bundle: true,
    write: false,
    format: 'iife',
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  const css = sheets('src/client')
    .filter((f) => !/login\.css$|[\\/]mobile[\\/]|[\\/]first-run[\\/]/.test(f))
    .map((f) => read(f).replace(/@import[^;]+;/g, ''))
    .join('\n');
  const shots = process.env.PROCESSES_SHOTS;
  if (shots) mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ headless: true, executablePath: chrome! });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors: string[] = [];
    const files: string[] = [];
    let view: ProcessesView = VIEW;
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('http://office.test/**', async (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === '/') return r.fulfill({ contentType: 'text/html', body: `<!doctype html><html data-theme="portal-light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${css}</style></head><body class="lite"><main class="lite-main board"><div id="host" style="height:100%"></div></main><div id="modal-root"></div><div id="toasts"></div></body></html>` });
      if (u.pathname === '/api/processes') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(view) });
      if (u.pathname === '/api/deliverables/file') {
        files.push(u.searchParams.get('path') ?? '');
        return r.fulfill({ contentType: 'text/html', body: `<html><body style="margin:0;font:40px sans-serif"><header style="background:#036;color:#fff;padding:30px">Visitor Registration</header><h1 style="padding:30px">${u.searchParams.get('path')}</h1></body></html>` });
      }
      return r.fulfill({ status: 404, body: '' });
    });
    await page.goto('http://office.test/');
    await page.addScriptTag({ content: out.outputFiles[0].text });
    const T = <R>(js: string) => page.evaluate(js) as Promise<R>;
    await page.waitForSelector('.pcs-proc');
    const head = await T<string>(`document.querySelector('.pcs-head').innerText`);
    assert.match(head, /Read from design\/process-model\.json on main @ abcdef1\. Built is read from the app’s model at the same commit\./);
    assert.deepEqual(await T<string[]>(`[...document.querySelectorAll('.pcs-role')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim())`), ['H Host 1 processes', 'R Reception 2 processes', 'E Everyone 2 processes']);
    // Host: one process, 2 of 2 steps built, a page not on any step.
    const list = await T<string>(`document.querySelector('.pcs-list').innerText`);
    assert.match(list, /Host’s processes\s+Register a visit\s+3\/3 steps built\s+1 differs\s+2 \?/i);
    assert.match(list, /Not in a process yet[\s\S]*Visits\.Host_Settings/i);
    // The swimlanes: three lanes, screens on their wireframes in sandboxed frames.
    assert.deepEqual(await T<string[]>(`[...document.querySelectorAll('.pcs-lanehead')].map((x) => x.firstChild.textContent)`), ['Host', 'Reception', 'System']);
    assert.equal(await T<number>(`document.querySelectorAll('.pcs-canvas .pcs-screen').length`), 2);
    assert.equal(await T<string>(`document.querySelector('.pcs-canvas .pcs-wf-frame').getAttribute('sandbox')`), '');
    assert.equal(await T<number>(`document.querySelectorAll('.pcs-canvas .pcs-dec').length`), 1);
    assert.ok((await T<number>(`document.querySelectorAll('.pcs-edges path:not(marker path)').length`)) >= 4, 'the edges');
    assert.match(await T<string>(`document.querySelector('.pcs-edges').textContent`), /yes[\s\S]*no/);
    await page.waitForFunction(`document.querySelector('.pcs-canvas').style.transform.startsWith('scale(')`);
    // The first screen is picked; its detail shows the wireframe and the Model link.
    let detail = await T<string>(`document.querySelector('.pcs-detail').innerText`);
    assert.match(detail, /Screen\s+New visit\s+Built in the app/i);
    assert.match(detail, /Page\s+Visits\.Visit_New/);
    assert.match(await T<string>(`document.querySelector('.pcs-detail a.btn').getAttribute('href')`), /tab=model&doc=Visits\.Visit_New&type=page/);
    await page.waitForFunction(`document.querySelector('.pcs-detail .pcs-wf-frame')`);
    if (shots) (await page.waitForTimeout(600), await page.screenshot({ path: path.join(shots, 'processes-host.png') }));
    assert.ok(page.frames().some((f) => f.url().includes('visit-new.html')), 'the wireframe frame loaded');
    // A step that differs.
    await page.click('.pcs-canvas .pcs-screen:nth-of-type(n) >> text=Check in');
    detail = await T<string>(`document.querySelector('.pcs-detail').innerText`);
    assert.match(detail, /Built, but differs from the map[\s\S]*Differs from the map\s+Reception can’t open Visits\.Desk_CheckIn/i);
    assert.match(detail, /2 open questions or assumptions pinned here/);
    // Reception: both processes; Built only hides the planned badge step.
    await page.click('.pcs-role >> text=Reception');
    await page.click('.pcs-proc >> text=Print a badge');
    assert.equal(await T<number>(`document.querySelectorAll('.pcs-canvas .pcs-screen.planned').length`), 1);
    assert.match(await T<string>(`document.querySelector('.pcs-detail').innerText`), /Planned, not built yet[\s\S]*Not built yet\s+Page Badge_Print isn’t in the app yet/i);
    await page.click('.pcs-head .pcs-seg button >> text=Built only');
    assert.equal(await T<number>(`document.querySelectorAll('.pcs-canvas .pcs-screen').length`), 0);
    assert.ok(files.includes('design/wireframes/visit-new.html'), 'the wireframe came from the Documents file route');
    // Phone width: no horizontal scroll.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.click('.pcs-head .pcs-seg button >> text=Planned + built');
    assert.ok(await T<boolean>(`document.documentElement.scrollWidth <= window.innerWidth + 1`), 'no horizontal scroll at phone width');
    // No model: the empty state says where it comes from.
    await page.setViewportSize({ width: 1440, height: 900 });
    view = EMPTY;
    await T(`T.refresh()`);
    await page.waitForSelector('.pcs-empty');
    assert.match(await T<string>(`document.querySelector('.pcs-empty').innerText`), /This project has no process map yet\.[\s\S]*design\/process-model\.json/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
