// ☁️ My Mendix apps in headless Chromium with every client stylesheet: the list (who you are, each app's place and
// action, role chips, the Portal link, search), Open goes into the project, Open folder opens the readiness check
// with the path filled in, Clone polls until done and then opens the check on the new folder, the pick of who you
// are, no token, the other folders, and ✕ / Esc give focus back. Neutral synthetic data; every call answered here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { findChrome } from '../scripts/perf/pages.mjs';
import type { MendixAppsView } from '../src/shared/mendix-apps.js';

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

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const A3 = '33333333-3333-4333-8333-333333333333';
const A4 = '44444444-4444-4444-8444-444444444444';
const me = { userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', fullName: 'Ada Example' };
const base = { active: true, accountName: 'Example Co' };
const OK = (cloneState?: 'running' | 'done'): MendixAppsView => ({
  state: 'ok',
  me,
  at: 1,
  apps: [
    { ...base, projectId: A2, name: 'Fleet', role: { name: 'Developer', admin: true, model: true }, place: { kind: 'project', floorId: 'fleet', mode: 'expert', dir: 'C:/w/fleet' } },
    { ...base, projectId: A1, name: 'Order Desk', role: { name: 'Developer', admin: false, model: true }, place: { kind: 'local', dir: 'C:/w/order-desk' } },
    { ...base, projectId: A3, name: 'Visitor Log', role: { name: 'Developer', admin: false, model: true }, place: { kind: 'remote', canClone: true, ...(cloneState ? { clone: { state: cloneState, dir: 'C:/p/mendix/visitor-log', at: 1 } } : {}) } },
    { ...base, projectId: A4, name: 'Read Only', role: { name: 'Viewer', admin: false, model: false }, place: { kind: 'remote', canClone: false } },
  ],
  others: [{ dir: 'C:/w/sandbox', name: 'sandbox', mpr: 'Sandbox' }],
});

test('the pieces: a module of its own, from Add a project for admins, the routes registered', () => {
  assert.match(read('src/client/ui/add-project.ts'), /openMendixApps/);
  assert.match(read('src/server/http/routes/index.ts'), /mendixAppsRoutes\.list/);
  assert.doesNotMatch(read('src/client/lite.ts'), /mendix-apps/);
});

const chrome = findChrome();
test('in a browser: the list, Open, Open folder, Clone, the pick, no token, focus back', { skip: chrome ? false : 'no Chromium here' }, async () => {
  const out = await build({
    stdin: {
      contents: `import { openMendixApps } from './mendix-apps';
        const went = [];
        const btn = document.getElementById('opener');
        btn.addEventListener('click', () => openMendixApps({ go: (id) => went.push(id) }));
        window.T = { went };`,
      resolveDir: path.join(root, 'src/client/ui'),
      loader: 'ts',
    },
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
  const browser = await chromium.launch({ headless: true, executablePath: chrome! });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let view: MendixAppsView = OK();
    let polls = 0;
    const posts: { url: string; body: unknown }[] = [];
    const ready: string[] = [];
    await page.route('http://office.test/**', async (r) => {
      const u = new URL(r.request().url());
      const json = (v: unknown, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
      if (u.pathname === '/') return r.fulfill({ contentType: 'text/html', body: `<!doctype html><html data-theme="portal-light"><head><meta charset="utf-8"><style>${css}</style></head><body><button id="opener">open</button><div id="modal-root"></div><div id="toasts"></div></body></html>` });
      if (u.pathname === '/api/mendix-apps') {
        if (view.state === 'ok' && view.apps[2].place.kind === 'remote' && view.apps[2].place.clone?.state === 'running' && ++polls >= 2) view = OK('done');
        return json(view);
      }
      if (u.pathname === '/api/mendix-apps/clone') {
        posts.push({ url: u.pathname, body: r.request().postDataJSON() });
        view = OK('running');
        return json({ dir: 'C:/p/mendix/visitor-log' }, 202);
      }
      if (u.pathname === '/api/mendix-apps/me') {
        posts.push({ url: u.pathname, body: r.request().postDataJSON() });
        view = OK();
        return json({ ok: true });
      }
      if (u.pathname === '/api/expert/ready') {
        ready.push((r.request().postDataJSON() as { path: string }).path);
        return json({ error: 'not in this test' }, 400);
      }
      return json({}, 404);
    });
    const T = <R>(js: string) => page.evaluate(js) as Promise<R>;
    const open = async () => {
      await page.click('#opener');
      await page.waitForSelector('.mx-apps');
    };
    await page.goto('http://office.test/');
    await page.addScriptTag({ content: out.outputFiles[0].text });

    // The list.
    await open();
    await page.waitForSelector('.mx-apps-row');
    assert.equal(await T<string>(`document.querySelector('.mx-apps-who').textContent`), 'Signed in to Mendix as Ada Example · 4 apps, 2 on this machine');
    const rows = await T<string[][]>(`[...document.querySelectorAll('.mx-apps-card:first-child .mx-apps-row')].map((r) => [r.querySelector('.mx-apps-name').textContent, r.querySelector('.mx-apps-act').textContent])`);
    assert.deepEqual(rows, [
      ['FleetAdminDeveloper', 'Open'],
      ['Order DeskDeveloper', 'Open folder'],
      ['Visitor LogDeveloper', 'Clone'],
      ['Read OnlyViewer', 'No model access'],
    ]);
    assert.equal(await T<string>(`document.querySelector('.mx-apps-portal').getAttribute('href')`), `https://sprintr.home.mendix.com/link/project/${A2}`);
    assert.match(await T<string>(`document.querySelectorAll('.mx-apps-card')[1].textContent`), /Other app folders on this machine \(1\).*Sandbox/);
    // Search.
    await page.fill('.mx-apps-search', 'order');
    assert.equal(await T<number>(`document.querySelectorAll('.mx-apps-card:first-child .mx-apps-row').length`), 1);
    await page.fill('.mx-apps-search', '');

    // ✕ and Esc: focus back on the opener.
    await page.click('.mx-apps .close');
    await page.waitForFunction(() => !document.querySelector('.mx-apps'));
    assert.equal(await T<string>(`document.activeElement.id`), 'opener');
    await open();
    await page.waitForSelector('.mx-apps-row');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.mx-apps'));
    assert.equal(await T<string>(`document.activeElement.id`), 'opener');

    // Open: into the project.
    await open();
    await page.waitForSelector('.mx-apps-row');
    await page.click('.mx-apps-row:nth-child(1) .mx-apps-act button');
    assert.deepEqual(await T<string[]>(`T.went`), ['fleet']);
    assert.equal(await T<boolean>(`!!document.querySelector('.mx-apps')`), false);

    // Open folder: the readiness check, path filled in and checked.
    await open();
    await page.waitForSelector('.mx-apps-row');
    await page.click('.mx-apps-row:nth-child(2) .mx-apps-act button');
    await page.waitForSelector('.xs-open');
    assert.equal(await T<string>(`document.querySelector('.xs-open-path').value`), 'C:/w/order-desk');
    await page.waitForFunction(() => document.querySelector('.xs-open-err')?.textContent === 'not in this test');
    assert.deepEqual(ready, ['C:/w/order-desk']);
    await page.click('.xs-open footer .btn:not(.primary)');

    // Clone: polls while it runs, then opens the check on the new folder.
    await open();
    await page.waitForSelector('.mx-apps-row');
    await page.click('.mx-apps-row:nth-child(3) .mx-apps-act button');
    await page.waitForSelector('.mx-apps-busy');
    assert.deepEqual(posts.at(-1), { url: '/api/mendix-apps/clone', body: { projectId: A3 } });
    await page.waitForSelector('.xs-open', { timeout: 10_000 });
    assert.equal(await T<string>(`document.querySelector('.xs-open-path').value`), 'C:/p/mendix/visitor-log');
    await page.click('.xs-open footer .btn:not(.primary)');

    // The pick.
    view = { state: 'pick', members: [me, { userId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', fullName: 'Sam Example' }], others: [] };
    await open();
    await page.waitForSelector('.mx-apps-pick button');
    assert.match(await T<string>(`document.querySelector('.mx-apps-who').textContent`), /Which one is you/);
    await page.click('.mx-apps-pick button:first-child');
    await page.waitForSelector('.mx-apps-row');
    assert.deepEqual(posts.at(-1), { url: '/api/mendix-apps/me', body: { userId: me.userId } });
    await page.keyboard.press('Escape');

    // No token.
    view = { state: 'no-token' };
    await open();
    await page.waitForFunction(() => /Connect your Mendix account first/.test(document.querySelector('.mx-apps-out')?.textContent ?? ''));
    await page.keyboard.press('Escape');

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
