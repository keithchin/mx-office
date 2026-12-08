// 🔀 GET /api/processes?floor=: the Processes tab's view (server/processes/): the toolkit's process model on main,
// its wireframes, the pinned questions, and each step checked against the app's model at that commit. Read-only;
// anyone signed in may read it, as the Documents page.

import { processesView } from '../../processes/index.js';
import { send } from '../util.js';
import type { Route } from '../router.js';
import { floorParam } from './files.js';

export const processesRoutes = {
  view: {
    method: 'GET',
    path: '/api/processes',
    auth: 'session',
    async handle(ctx, { res, url }) {
      const floor = floorParam(ctx, url);
      if (!floor) return send(res, 404, { error: 'No such project' });
      return send(res, 200, await processesView(ctx, floor), { 'cache-control': 'no-store' });
    },
  },
} satisfies Record<string, Route>;
