// Project Management › Processes (/lite?tab=processes), from the tab registry (tabs/registry.ts): every business
// process of the app per user role, each screen step on its wireframe, each step built, planned or differing
// (server/processes/). Between the Design gallery (27) and Standup. Shown on Expert-mode projects too: it is
// about the app, not the team. The page (page.ts and its stylesheet) loads the first time the tab is shown; it
// asks the office when shown, never while hidden (no timers).

import { registerTab, type TabHooks } from '../../tabs/registry';
import type * as Page from './page';

registerTab({
  id: 'processes',
  group: 'pm',
  order: 28,
  label: 'Processes',
  tooltip: 'Every business process in the app, per user role: the screens on their wireframes, the logic behind them, and what is built',
  icon: '🔀',
  mount: (container) => {
    let hooks: TabHooks | undefined;
    let wanted: 'show' | 'refresh' | undefined = 'show';
    const page: Promise<typeof Page> = import('./page');
    void page.then(({ processesTab }) => {
      hooks = processesTab(container);
      if (wanted) hooks[wanted]?.();
    });
    return {
      show: () => (hooks ? hooks.show?.() : (wanted = 'show')),
      hide: () => (hooks ? hooks.hide?.() : (wanted = undefined)),
      refresh: () => (hooks ? hooks.refresh?.() : (wanted = 'refresh')),
    };
  },
});
