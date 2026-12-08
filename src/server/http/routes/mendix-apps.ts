// ☁️ My Mendix apps (server/mendix-apps/): GET /api/mendix-apps lists the apps the connected Mendix account is a
// member of and where each stands on this machine (`fresh=1` asks Mendix again); POST /api/mendix-apps/me {userId}
// is the person's pick of which member they are; POST /api/mendix-apps/clone {projectId} starts a clone from Team
// Server. All three: signed in, admins only (they add projects); the POSTs from the office's own pages only.

import type { Route, RouteRequest } from '../router.js';
import type { Ctx } from '../../office/context.js';
import type { Session } from '../../auth.js';
import { readBody, sameOrigin, send } from '../util.js';
import { mendixAppsOf } from '../../mendix-apps/index.js';
import { audit } from '../../audit/index.js';

type Req = RouteRequest & { session: Session };
const NO_STORE = { 'cache-control': 'no-store' };

async function body(req: Req['req']): Promise<Record<string, unknown> | undefined> {
  try {
    const v = JSON.parse((await readBody(req, 4 * 1024)) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

const admin = (ctx: Ctx, { res, session }: Req) => (ctx.meOf(session.account?.id).admin ? true : void send(res, 403, { error: 'Only admins (operators) can see and add Mendix apps' }));

async function post(ctx: Ctx, a: Req): Promise<Record<string, unknown> | undefined> {
  if (!sameOrigin(a.req, ctx.cfg)) return void send(a.res, 403, { error: 'Forbidden' });
  if (!admin(ctx, a)) return;
  const b = await body(a.req);
  if (!b) return void send(a.res, 400, { error: 'Send JSON' });
  return b;
}

export const mendixAppsRoutes = {
  list: {
    method: 'GET',
    path: '/api/mendix-apps',
    auth: 'session',
    async handle(ctx, a) {
      if (!admin(ctx, a)) return;
      return send(a.res, 200, await mendixAppsOf(ctx).view(a.url.searchParams.get('fresh') === '1'), NO_STORE);
    },
  },
  me: {
    method: 'POST',
    path: '/api/mendix-apps/me',
    auth: 'session',
    async handle(ctx, a) {
      const b = await post(ctx, a);
      if (!b) return;
      const r = mendixAppsOf(ctx).pick(String(b.userId ?? ''));
      return 'error' in r ? send(a.res, 409, r) : send(a.res, 200, r);
    },
  },
  clone: {
    method: 'POST',
    path: '/api/mendix-apps/clone',
    auth: 'session',
    async handle(ctx, a) {
      const b = await post(ctx, a);
      if (!b) return;
      const r = await mendixAppsOf(ctx).clone(String(b.projectId ?? ''));
      if ('error' in r) return send(a.res, 409, r);
      const by = a.session.account?.name ?? 'an admin';
      audit.record({ actor: { kind: 'human', name: by }, action: 'mendix-apps.clone', target: { kind: 'mendix-app', id: String(b.projectId), label: 'Mendix app' }, summary: `Started cloning a Mendix app from Team Server into ${r.dir}`, severity: 'info' });
      return send(a.res, 202, r);
    },
  },
} satisfies Record<string, Route>;
