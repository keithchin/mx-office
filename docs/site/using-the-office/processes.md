---
title: Processes
description: Every business process in the app per user role, each screen on its wireframe, and what of it is built.
weight: 10.5
---

The **🔀 Processes** tab (Project Management, between the Design gallery and Standup) shows every business process in the app, **per user role**: the screens on their wireframes, the logic behind them, and which steps the app already has.

![The Processes tab](../images/processes.png)

## Where it comes from

The tab draws the toolkit's process map: `design/process-model.json` (or `analysis/<name>/design/process-model.json`), which the Chief Analyst writes at Stage 2 close and the Lead Designer completes with wireframes at Stage 3. It is read where the [Documents](deliverables.md#the-process-map) page reads it: the project's main branch on origin, or the project folder when there is no remote.

- **Lanes** are the user roles, the system, scheduled work and outside parties. Each role lane is matched to the app's user role of the same name (case, spaces, `-` and `_` ignored).
- **Wireframes** are matched to pages by the toolkit's own rule: a wireframe's `data-mx-page`, else its file name, with `PAGE-MAP.tsv` beside the wireframes for the rest.
- **Open questions and assumptions** pinned to a step show as a purple **?** on it, as on the process map.

No model yet: the tab says so and what writes one. Parts of the model it can't use are listed under the title.

## Using it

1. Pick a role under **Show the app as** (or **Everyone**). The list shows that role's processes with how many steps are built, and the pages the role may open that sit on no step (*Not in a process yet*).
2. Pick a process. It is drawn as swimlanes running down the page: screens as their wireframe, logic as rounded boxes, decisions as diamonds, a step that continues in another process says so. **Fit** / **100%** zoom; **📄 Process map** opens the map document on that process.
3. Pick a step. On the right: its wireframe (**Open full size**), what differs from the map, the lane, page, microflows, status and use cases, where else the page is used, and **📐 Open in the Model tab**.

**Planned + built / Built only / Planned only** filters the steps.

## Built, planned, differs

Each step is checked against the app's model at the **same commit** as the map, read from the model's files in git (no Studio Pro, nothing from the running app):

| Mark | Means |
|---|---|
| ✓ green | **Built**: the page and the microflows it names are in the app, and the lane's role may open and run them. |
| dashed | **Planned**: none of it is in the app yet. |
| ! amber | **Differs**: it is in the app, but not as the map says: a microflow is missing, or the role can't open the page or run the microflow. The step's panel says which. |

Decisions and ends aren't checked. A microflow named with `*` (for example `SUB_Notify_*`) matches any microflow of that shape. Pages of Marketplace modules never count as *not in a process yet*.

The tab only reads; it changes nothing in the project. The comparison is by structure (names and roles), not by what is on each page.
