// ☁️ My Mendix apps (from ➕ Add a project, admins): every Mendix app the connected Mendix account is a member of
// (server/mendix-apps/), each with where it stands here and one action: Open (an office project), Open folder (a
// folder on this machine: the readiness check of Open existing toolkit project, filled in), Clone (from Team Server,
// then the readiness check on the new folder) or nothing (a role with no model access). Below: app folders on this
// machine that no app of the account matched. Asked again only on ↻ and while a clone runs (every 2 s).

import './mendix-apps.css';
import { h, openModal } from './dom';
import { openExistingProject } from './expert/open';
import { portalUrl } from '../../shared/team-server';
import type { MendixAppRow, MendixAppsView, OtherFolder } from '../../shared/mendix-apps';

export interface MendixAppsOptions {
  go(floorId: string): void;
}

const POLL_MS = 2_000;

async function getView(fresh: boolean): Promise<MendixAppsView | { error: string }> {
  try {
    const res = await fetch(`/api/mendix-apps${fresh ? '?fresh=1' : ''}`, { credentials: 'same-origin' });
    const out = (await res.json().catch(() => ({}))) as MendixAppsView & { error?: string };
    return res.ok ? out : { error: out.error ?? `HTTP ${res.status}` };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

async function post<T>(url: string, body: unknown): Promise<T | { error: string }> {
  try {
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = (await res.json().catch(() => ({}))) as T & { error?: string };
    return res.ok ? out : { error: out.error ?? `HTTP ${res.status}` };
  } catch (err) {
    return { error: (err as Error).message };
  }
}

/** The readiness check of a folder, path filled in and checked. */
function openFolderCheck(dir: string, go: (id: string) => void) {
  const o = openExistingProject({ go });
  o.input.value = dir;
  void o.run(false);
}

export function openMendixApps(opts: MendixAppsOptions) {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const search = h('input.mx-apps-search', { type: 'search', placeholder: 'Search your apps', 'aria-label': 'Search your Mendix apps', autocomplete: 'off', spellcheck: 'false' }) as HTMLInputElement;
  const refresh = h('button.btn', { type: 'button', title: 'Ask Mendix again' }, '↻');
  const close = h('button.btn.close', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)' }, '✕');
  const who = h('p.mx-apps-who', { 'aria-live': 'polite' });
  const out = h('div.mx-apps-out');
  let view: MendixAppsView | undefined;
  let error = '';
  let timer: number | undefined;
  /** Clones started here that already opened their readiness check. */
  const opened = new Set<string>();
  let filter = '';

  const el = h(
    'div.modal.mx-apps',
    { role: 'dialog', 'aria-label': 'My Mendix apps' },
    h('header', {}, h('h2', {}, '☁️ My Mendix apps'), close),
    h('div.body', {}, h('div.mx-apps-bar', {}, search, refresh), who, out),
    h('footer', {}, h('span.grow', {}, 'The apps your Mendix account is a member of, from Settings › Connections · Esc to close')),
  );
  const modal = openModal(el, {
    onClose: () => {
      clearTimeout(timer);
      opener?.focus();
    },
  });
  close.addEventListener('click', () => modal.close());

  const leave = (fn: () => void) => {
    modal.close();
    fn();
  };

  const action = (a: MendixAppRow): HTMLElement => {
    const p = a.place;
    if (p.kind === 'project') {
      const b = h('button.btn.primary', { type: 'button', title: p.dir }, 'Open');
      b.addEventListener('click', () => leave(() => opts.go(p.floorId)));
      return b;
    }
    if (p.kind === 'local') {
      const b = h('button.btn', { type: 'button', title: `Check ${p.dir} and attach it (Expert mode)` }, 'Open folder');
      b.addEventListener('click', () => leave(() => openFolderCheck(p.dir, opts.go)));
      return b;
    }
    if (p.clone?.state === 'running') return h('span.mx-apps-busy', { title: p.clone.dir }, '⏳ Cloning…');
    if (p.clone?.state === 'done') {
      const b = h('button.btn.primary', { type: 'button', title: p.clone.dir }, 'Open folder');
      b.addEventListener('click', () => leave(() => openFolderCheck(p.clone!.dir, opts.go)));
      return b;
    }
    if (!p.canClone) return h('span.mx-apps-muted', { title: 'Your role on this app has no access to its model' }, 'No model access');
    const b = h('button.btn', { type: 'button', title: 'Clone it from Team Server into the projects home, then check it' }, p.clone?.state === 'failed' ? 'Clone again' : 'Clone');
    b.addEventListener('click', async () => {
      b.setAttribute('disabled', '');
      const r = await post<{ dir: string }>('/api/mendix-apps/clone', { projectId: a.projectId });
      if ('error' in r) {
        error = r.error;
        b.removeAttribute('disabled');
        return draw();
      }
      error = '';
      await load(false);
    });
    return b;
  };

  const placeLine = (a: MendixAppRow): string => {
    const p = a.place;
    if (p.kind === 'project') return `${p.mode === 'expert' ? 'Expert' : 'Team'} project · ${p.dir}`;
    if (p.kind === 'local') return `${p.byName ? 'Folder with the same name' : 'On this machine'} · ${p.dir}`;
    if (p.clone?.state === 'running') return `Cloning into ${p.clone.dir}`;
    if (p.clone?.state === 'done') return `Cloned into ${p.clone.dir}`;
    if (p.clone?.state === 'failed') return p.clone.error ?? 'The clone failed';
    return 'Not on this machine';
  };

  const appRow = (a: MendixAppRow) =>
    h(
      'div.mx-apps-row',
      { 'data-place': a.place.kind, 'data-failed': a.place.kind === 'remote' && a.place.clone?.state === 'failed' ? 'true' : null },
      h(
        'div.mx-apps-main',
        {},
        h('div.mx-apps-name', {}, a.name, a.active ? null : h('span.mx-apps-chip', {}, 'inactive'), a.role?.admin ? h('span.mx-apps-chip', {}, 'Admin') : null, a.role?.name ? h('span.mx-apps-chip.soft', {}, a.role.name) : null),
        h('div.mx-apps-sub', {}, [a.accountName, placeLine(a)].filter(Boolean).join(' · ')),
      ),
      h('a.mx-apps-portal', { href: portalUrl(a.projectId), target: '_blank', rel: 'noopener', title: 'Open the app in the Mendix Portal' }, 'Portal ↗'),
      h('div.mx-apps-act', {}, action(a)),
    );

  const otherRow = (f: OtherFolder) => {
    const b = h('button.btn', { type: 'button', title: `Check ${f.dir} and attach it (Expert mode)` }, f.floorId ? 'Open' : 'Open folder');
    b.addEventListener('click', () => leave(() => (f.floorId ? opts.go(f.floorId) : openFolderCheck(f.dir, opts.go))));
    return h('div.mx-apps-row', { 'data-place': 'other' }, h('div.mx-apps-main', {}, h('div.mx-apps-name', {}, f.mpr ?? f.name), h('div.mx-apps-sub', {}, f.dir)), h('span'), h('div.mx-apps-act', {}, b));
  };

  const othersCard = (others: OtherFolder[]) =>
    others.length ? h('section.mx-apps-card', {}, h('h3', {}, `Other app folders on this machine (${others.length})`), h('p.mx-apps-note', {}, 'Folders with a Mendix app that none of your apps matched, such as one whose code lives on GitHub.'), ...others.map(otherRow)) : null;

  const draw = () => {
    const errs = error ? [h('p.mx-apps-err', { role: 'alert' }, error)] : [];
    if (!view) {
      who.textContent = '';
      return out.replaceChildren(...errs, errs.length ? h('span') : h('p.mx-apps-note', {}, 'Asking Mendix for your apps…'));
    }
    if (view.state === 'no-token') {
      who.textContent = '';
      return out.replaceChildren(...errs, h('p.mx-apps-note', {}, 'Connect your Mendix account first: Settings › Connections › Mendix, with a token that has the mx:app:metadata:read scope (and mx:modelrepository:repo:read to clone).'));
    }
    if (view.state === 'error') {
      who.textContent = '';
      return out.replaceChildren(...errs, h('p.mx-apps-err', { role: 'alert' }, view.error), othersCard(view.others) ?? h('span'));
    }
    if (view.state === 'pick') {
      who.textContent = 'Mendix lets your token read several people’s apps (a company admin). Which one is you?';
      const btns = view.members.map((m) => {
        const b = h('button.btn', { type: 'button' }, m.fullName);
        b.addEventListener('click', async () => {
          const r = await post<{ ok: true }>('/api/mendix-apps/me', { userId: m.userId });
          error = 'error' in r ? r.error : '';
          if ('error' in r) return draw();
          await load(true);
        });
        return b;
      });
      return out.replaceChildren(...errs, h('div.mx-apps-pick', {}, ...btns), othersCard(view.others) ?? h('span'));
    }
    const q = filter.trim().toLowerCase();
    const apps = view.apps.filter((a) => !q || a.name.toLowerCase().includes(q) || (a.accountName ?? '').toLowerCase().includes(q));
    const here = view.apps.filter((a) => a.place.kind !== 'remote').length;
    who.textContent = `Signed in to Mendix as ${view.me.fullName || 'you'} · ${view.apps.length} app${view.apps.length === 1 ? '' : 's'}, ${here} on this machine`;
    out.replaceChildren(
      ...errs,
      h('section.mx-apps-card', {}, ...(apps.length ? apps.map(appRow) : [h('p.mx-apps-note', {}, q ? 'Nothing matches.' : 'Your Mendix account isn’t a member of any app yet.')])),
      othersCard(view.others.filter((f) => !q || f.name.toLowerCase().includes(q) || (f.mpr ?? '').toLowerCase().includes(q))) ?? h('span'),
    );
  };

  const load = async (fresh: boolean) => {
    clearTimeout(timer);
    const r = await getView(fresh);
    if ('error' in r && !('state' in r)) error = r.error;
    else view = r as MendixAppsView;
    draw();
    if (view?.state !== 'ok') return;
    // A clone that finished since: its readiness check opens once.
    for (const a of view.apps) {
      if (a.place.kind === 'remote' && a.place.clone?.state === 'done' && !opened.has(a.projectId) && cloning.has(a.projectId)) {
        opened.add(a.projectId);
        cloning.delete(a.projectId);
        return leave(() => openFolderCheck((a.place as { clone: { dir: string } }).clone.dir, opts.go));
      }
      if (a.place.kind === 'remote' && a.place.clone?.state === 'running') cloning.add(a.projectId);
    }
    if (view.apps.some((a) => a.place.kind === 'remote' && a.place.clone?.state === 'running')) timer = window.setTimeout(() => void load(false), POLL_MS);
  };
  /** Clones seen running while this list was open. */
  const cloning = new Set<string>();

  search.addEventListener('input', () => {
    filter = search.value;
    draw();
  });
  refresh.addEventListener('click', () => void load(true));
  draw();
  void load(false);
  setTimeout(() => search.focus(), 30);
  return { modal, load };
}
