// ☁️ My Mendix apps (shared/mendix-apps.ts, server/mendix-apps/): finding the token's own Mendix user from an app we
// know (one member answers; a company admin's several are a pick, unless the git name settles it), the paged app
// list, the read-only folder scan (Studio Pro's sprintr id, a Team Server remote, an .mpr), matching apps to office
// projects, folders and nothing, Clone from Team Server with a fake git, and that without a token nothing is asked.
// Fakes only: no Mendix, no git server. Neutral example apps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { appOf, listUserApps, membersOf, whoAmI } from '../src/server/mendix-apps/api.js';
import { appIdsInGitConfig, lookAtFolder, scanFolders } from '../src/server/mendix-apps/scan.js';
import { cloneDest, matchApps, MendixAppsService, tokenHash } from '../src/server/mendix-apps/index.js';
import { appSlug } from '../src/shared/mendix-apps.js';
import type { TsGit } from '../src/server/team-server/git.js';

const A1 = '11111111-1111-4111-8111-111111111111';
const A2 = '22222222-2222-4222-8222-222222222222';
const A3 = '33333333-3333-4333-8333-333333333333';
const ME = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SAM = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TOKEN = 'pat-secret-value';

const item = (projectId: string, name: string, model = true) => ({ projectId, name, active: true, account: { accountId: 'x', accountName: 'Example Co' }, role: { name: model ? 'Developer' : 'Viewer', isAdministrator: false, hasRepositoryAccess: model } });

interface Fake {
  calls: string[];
  fetch: typeof fetch;
}
/** A Mendix that answers by URL: `apps[userId]` (only `allowed` ids may list), members of each app. */
function fakeMendix(o: { apps: Record<string, ReturnType<typeof item>[]>; allowed: string[]; members?: Record<string, unknown>; deploy?: unknown; pageSize?: number }): Fake {
  const calls: string[] = [];
  const f = async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${url.pathname}${url.search}`);
    assert.equal((init?.headers as Record<string, string>).Authorization, `MxToken ${TOKEN}`);
    assert.ok(!String(input).includes(TOKEN), 'the token is never in a URL');
    const json = (status: number, v: unknown) => new Response(JSON.stringify(v), { status });
    let m = /\/v2\/users\/([^/]+)\/projects$/.exec(url.pathname);
    if (m) {
      if (!o.allowed.includes(m[1])) return json(403, { error: { message: 'Not allowed' } });
      const all = o.apps[m[1]] ?? [];
      const limit = Math.min(Number(url.searchParams.get('limit')) || 100, o.pageSize ?? 100);
      const offset = Number(url.searchParams.get('offset')) || 0;
      const items = all.slice(offset, offset + limit);
      return json(200, { page: { totalElements: all.length, offset, elements: items.length }, items });
    }
    m = /\/v2\/projects\/([^/]+)\/members$/.exec(url.pathname);
    if (m) return o.members?.[m[1]] ? json(200, o.members[m[1]]) : json(404, { error: { message: 'No such project' } });
    if (url.pathname.endsWith('/api/v4/apps')) return json(200, o.deploy ?? []);
    return json(404, {});
  };
  return { calls, fetch: f as typeof fetch };
}

function tmp(t: { after(fn: () => void): void }) {
  const root = mkdtempSync(path.join(tmpdir(), 'agent-office-mxapps-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  return root;
}
const put = (file: string, text: string) => (mkdirSync(path.dirname(file), { recursive: true }), writeFileSync(file, text));

test('appOf cleans an item; non-ids are dropped', () => {
  assert.deepEqual(appOf(item(A1, 'Order Desk')), { projectId: A1, name: 'Order Desk', active: true, accountName: 'Example Co', role: { name: 'Developer', admin: false, model: true } });
  assert.equal(appOf({ projectId: 'nope', name: 'x' }), undefined);
  assert.equal(appSlug('Order Desk (v2)!'), 'order-desk-v2');
  assert.equal(appSlug('***'), 'mendix-app');
});

test('the app list follows its pages, sorted by name; a 403 is the missing scope in words', async () => {
  const many = Array.from({ length: 7 }, (_, i) => item(`${String(i).repeat(8)}-0000-4000-8000-000000000000`, `App ${7 - i}`));
  const f = fakeMendix({ apps: { [ME]: many }, allowed: [ME], pageSize: 3 });
  const apps = await listUserApps({ token: TOKEN, fetch: f.fetch }, ME);
  assert.equal(apps.length, 7);
  assert.deepEqual(apps.map((a) => a.name).slice(0, 2), ['App 1', 'App 2']);
  assert.equal(f.calls.length, 3, 'three pages');
  await assert.rejects(listUserApps({ token: TOKEN, fetch: f.fetch }, SAM), /mx:app:metadata:read/);
});

test('members: flat or under user', async () => {
  const f = fakeMendix({ apps: {}, allowed: [], members: { [A1]: { items: [{ userId: ME, fullName: 'Ada Example' }, { user: { userId: SAM, fullName: 'Sam Example' } }, { nope: 1 }] } } });
  assert.deepEqual(await membersOf({ token: TOKEN, fetch: f.fetch }, A1), [
    { userId: ME, fullName: 'Ada Example' },
    { userId: SAM, fullName: 'Sam Example' },
  ]);
});

test('who am I: one member answers; an admin is a pick unless the git name settles it; the Deploy list is the last way in; no app known says so', async () => {
  const members = { [A1]: { items: [{ userId: SAM, fullName: 'Sam Example' }, { userId: ME, fullName: 'Ada Example' }] } };
  const one = fakeMendix({ apps: { [ME]: [] }, allowed: [ME], members });
  assert.deepEqual(await whoAmI({ token: TOKEN, fetch: one.fetch }, [A1]), { me: { userId: ME, fullName: 'Ada Example' } });

  const admin = fakeMendix({ apps: { [ME]: [], [SAM]: [] }, allowed: [ME, SAM], members });
  const pick = await whoAmI({ token: TOKEN, fetch: admin.fetch }, [A1]);
  assert.ok('pick' in pick && pick.pick.length === 2);
  assert.deepEqual(await whoAmI({ token: TOKEN, fetch: admin.fetch }, [A1], 'ada example'), { me: { userId: ME, fullName: 'Ada Example' } });

  const viaDeploy = fakeMendix({ apps: { [ME]: [] }, allowed: [ME], members, deploy: [{ projectId: A1, name: 'Order Desk' }] });
  assert.ok('me' in (await whoAmI({ token: TOKEN, fetch: viaDeploy.fetch }, [])));

  const none = fakeMendix({ apps: {}, allowed: [] });
  const r = await whoAmI({ token: TOKEN, fetch: none.fetch }, []);
  assert.ok('error' in r && /couldn’t find any Mendix app/.test(r.error));
});

test('the scan reads files only: sprintr id, a Team Server remote, an .mpr; skips .studio-pro and node_modules', (t) => {
  const root = tmp(t);
  const home = path.join(root, 'home');
  const projects = path.join(root, 'projects');
  put(path.join(home, 'order-desk', '.git', 'config'), `[core]\n\tbare = false\n[mendix]\n\tsprintr-project-id = ${A1.toUpperCase()}\n`);
  put(path.join(home, 'order-desk', 'OrderDesk.mpr'), '');
  put(path.join(home, 'Visitor Log', '.git', 'config'), `[remote "origin"]\n\turl = https://github.com/example/visitor-log.git\n`);
  put(path.join(home, 'Visitor Log', 'VisitorLog.mpr'), '');
  put(path.join(home, 'notes', 'readme.md'), '');
  put(path.join(projects, 'example', 'fleet', '.git', 'config'), `[remote "teamserver"]\n\turl = https://git.api.mendix.com/${A2}.git\n`);
  put(path.join(projects, 'example', '.studio-pro', 'fleet', 'Fleet.mpr'), '');
  put(path.join(projects, 'example', 'node_modules', 'Junk.mpr'), '');
  assert.deepEqual(appIdsInGitConfig(`url = https://git.api.mendix.com/${A2}.git\n sprintr-project-id = ${A1}`).sort(), [A1, A2]);
  assert.equal(lookAtFolder(path.join(home, 'notes')), undefined);
  const found = scanFolders({ projectsDir: projects, shallow: [home] });
  assert.deepEqual(
    found.map((f) => [f.name, f.mpr ?? null, f.appIds]),
    [
      ['fleet', null, [A2]],
      ['order-desk', 'OrderDesk', [A1]],
      ['Visitor Log', 'VisitorLog', []],
    ],
  );
});

test('matching: an office project by its record or folder, a folder by id or by name, else remote; the rest are other folders', () => {
  const apps = [appOf(item(A1, 'Order Desk'))!, appOf(item(A2, 'Fleet'))!, appOf(item(A3, 'Visitor Log'))!, appOf(item('44444444-4444-4444-8444-444444444444', 'Read Only', false))!, appOf(item('55555555-5555-4555-8555-555555555555', 'Elsewhere'))!];
  const folders = [
    { dir: '/w/order-desk', name: 'order-desk', mpr: 'OrderDesk', appIds: [A1] },
    { dir: '/p/fleet', name: 'fleet', appIds: [A2] },
    { dir: '/w/Visitor Log', name: 'Visitor Log', mpr: 'VisitorLog', appIds: [] },
    { dir: '/w/sandbox', name: 'sandbox', mpr: 'Sandbox', appIds: [] },
  ];
  const projects = [{ id: 'fleet', dir: '/p/fleet', mode: 'expert' as const }];
  const { rows, others } = matchApps(apps, folders, projects, new Map());
  const place = (n: string) => rows.find((r) => r.name === n)!.place;
  assert.deepEqual(place('Order Desk'), { kind: 'local', dir: '/w/order-desk' });
  assert.deepEqual(place('Fleet'), { kind: 'project', floorId: 'fleet', mode: 'expert', dir: '/p/fleet' });
  assert.deepEqual(place('Visitor Log'), { kind: 'local', dir: '/w/Visitor Log', byName: true });
  assert.deepEqual(place('Read Only'), { kind: 'remote', canClone: false });
  assert.deepEqual(place('Elsewhere'), { kind: 'remote', canClone: true });
  assert.deepEqual(others, [{ dir: '/w/sandbox', name: 'sandbox', mpr: 'Sandbox' }]);
  // A project by its Team Server record alone.
  const byRec = matchApps([apps[0]], [], [{ id: 'od', dir: '/x/od', mode: 'team', appId: A1 }], new Map());
  assert.equal(byRec.rows[0].place.kind, 'project');
});

function ctxAt(root: string) {
  return { cfg: { dataDir: path.join(root, 'data') }, floors: new Map(), building: { projectsDir: path.join(root, 'projects') } } as never;
}

test('the service: no token asks nothing; the user id is kept with a token hash; a new token finds it again', async (t) => {
  const root = tmp(t);
  const home = path.join(root, 'home');
  put(path.join(home, 'order-desk', '.git', 'config'), `[mendix]\n\tsprintr-project-id = ${A1}\n`);
  let calls = 0;
  const noToken = new MendixAppsService(ctxAt(root), { token: () => undefined, fetch: (async () => (calls++, new Response('{}'))) as typeof fetch, roots: () => ({ shallow: [home] }), projects: () => [] });
  assert.deepEqual(await noToken.view(), { state: 'no-token' });
  assert.equal(calls, 0, 'no token: nothing asked');

  const f = fakeMendix({ apps: { [ME]: [item(A1, 'Order Desk'), item(A2, 'Fleet')] }, allowed: [ME], members: { [A1]: { items: [{ userId: ME, fullName: 'Ada Example' }] } } });
  let token = TOKEN;
  const svc = new MendixAppsService(ctxAt(root), { token: () => token, fetch: f.fetch, roots: () => ({ shallow: [home] }), projects: () => [], gitName: async () => undefined });
  const v = await svc.view();
  assert.equal(v.state, 'ok');
  if (v.state !== 'ok') return;
  assert.equal(v.me.fullName, 'Ada Example');
  assert.deepEqual(
    v.apps.map((a) => [a.name, a.place.kind]),
    [
      ['Fleet', 'remote'],
      ['Order Desk', 'local'],
    ],
  );
  const saved = readFileSync(path.join(root, 'data', 'mendix-apps', 'me.json'), 'utf8');
  assert.match(saved, new RegExp(tokenHash(TOKEN)));
  assert.ok(!saved.includes(TOKEN), 'the token is never written');
  // Cached a minute, then fresh asks again; the user id isn't looked for twice.
  const before = f.calls.length;
  await svc.view();
  assert.equal(f.calls.length, before, 'cached');
  await svc.view(true);
  assert.equal(f.calls.filter((c) => c.includes('/members')).length, 1, 'the stored user id is used');
  // Another token: found again.
  token = 'another-token';
  const g = fakeMendix({ apps: {}, allowed: [], members: {} });
  const svc2 = new MendixAppsService(ctxAt(root), { token: () => token, fetch: g.fetch, roots: () => ({ shallow: [home] }), projects: () => [], gitName: async () => undefined });
  const v2 = await svc2.view();
  assert.equal(v2.state, 'error');
  assert.ok(g.calls.some((c) => c.includes('/members')));
});

test('the service: an admin picks who they are', async (t) => {
  const root = tmp(t);
  const home = path.join(root, 'home');
  put(path.join(home, 'order-desk', '.git', 'config'), `[mendix]\n\tsprintr-project-id = ${A1}\n`);
  const f = fakeMendix({ apps: { [ME]: [item(A1, 'Order Desk')], [SAM]: [] }, allowed: [ME, SAM], members: { [A1]: { items: [{ userId: ME, fullName: 'Ada Example' }, { userId: SAM, fullName: 'Sam Example' }] } } });
  const svc = new MendixAppsService(ctxAt(root), { token: () => TOKEN, fetch: f.fetch, roots: () => ({ shallow: [home] }), projects: () => [], gitName: async () => 'Someone Else' });
  const v = await svc.view();
  assert.equal(v.state, 'pick');
  assert.deepEqual(svc.pick('cccccccc-cccc-4ccc-8ccc-cccccccccccc'), { error: 'That isn’t one of the members to pick from: open the list again' });
  assert.deepEqual(svc.pick(ME), { ok: true });
  const after = await svc.view();
  assert.equal(after.state, 'ok');
});

test('clone: into <projects>/mendix/<slug> with the token for that one command, Studio Pro’s config, refusals in words', async (t) => {
  const root = tmp(t);
  const home = path.join(root, 'home');
  mkdirSync(home, { recursive: true });
  const f = fakeMendix({ apps: { [ME]: [item(A1, 'Order Desk'), item(A2, 'Read Only', false)] }, allowed: [ME], deploy: [{ projectId: A1 }], members: { [A1]: { items: [{ userId: ME, fullName: 'Ada Example' }] } } });
  const seen: string[][] = [];
  let fail = false;
  const fakeGit = (): TsGit => ({
    async auth(dir, args) {
      seen.push(args);
      const i = args.indexOf('clone');
      if (i >= 0) {
        if (fail) return { code: 128, tail: ['fatal: Authentication failed (401)'], stdout: '' };
        const dest = args[args.length - 1];
        mkdirSync(dest, { recursive: true });
        execFileSync('git', ['init', '--quiet', dest]);
      }
      return { code: 0, tail: [], stdout: '' };
    },
    async plain() {
      return { code: 0, tail: [], stdout: '' };
    },
    hide: (s) => s.replaceAll(TOKEN, '…'),
  });
  const svc = new MendixAppsService(ctxAt(root), { token: () => TOKEN, fetch: f.fetch, roots: () => ({ shallow: [home], projectsDir: path.join(root, 'projects') }), projects: () => [], git: fakeGit, gitName: async () => undefined });
  assert.deepEqual(await svc.clone('nope'), { error: 'No such app' });
  assert.match(String((await svc.clone(A2) as { error: string }).error), /no access to its model/);
  // A folder already there with something in it: the next name.
  put(path.join(root, 'projects', 'mendix', 'order-desk', 'x.txt'), '');
  const r = await svc.clone(A1);
  assert.ok('dir' in r);
  assert.equal(r.dir, path.join(root, 'projects', 'mendix', 'order-desk-2'));
  await svc.settled(A1);
  assert.equal(svc.clones.get(A1)?.state, 'done');
  const clone = seen.find((a) => a.includes('clone'))!;
  assert.ok(clone.includes(`https://git.api.mendix.com/${A1}.git`));
  assert.ok(!clone.join(' ').includes(TOKEN));
  // Studio Pro's keys (studioProConfig runs real git on the fake checkout).
  const cfg = readFileSync(path.join(r.dir, '.git', 'config'), 'utf8');
  assert.match(cfg, new RegExp(`sprintr-project-id = ${A1}`));
  // Once it's there, it's local and no second clone.
  const v = await svc.view(true);
  assert.equal(v.state === 'ok' && v.apps.find((a) => a.projectId === A1)?.place.kind, 'local');
  // A refused clone says why in words.
  rmSync(r.dir, { recursive: true, force: true });
  fail = true;
  const r2 = await svc.clone(A1);
  assert.ok('dir' in r2);
  await svc.settled(A1);
  assert.equal(svc.clones.get(A1)?.state, 'failed');
  assert.match(svc.clones.get(A1)?.error ?? '', /Team Server refused the Mendix token/);
  assert.equal(cloneDest(path.join(root, 'projects', 'mendix'), 'Order Desk'), path.join(root, 'projects', 'mendix', 'order-desk-2'));
});
