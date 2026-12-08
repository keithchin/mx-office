// Every HTTP route the office answers, in the order they're tried: a new route goes where it has to
// come in that order (see http/router.ts). The public ones are tried first, then the sign-in check,
// then the rest; the last one answers every path left with the client bundle, or a 404.
import type { Route } from '../router.js';
import { agentRoutes } from './agents.js';
import { analysisRoutes } from './analysis.js';
import { firmRoutes } from './firm.js';
import { flowRoutes } from './flows.js';
import { auditRoutes } from './audit.js';
import { incidentRoutes } from './incidents.js';
import { incidentBulkRoutes } from './incidents-bulk.js';
import { chatterRoutes } from './chatter.js';
import { connectionsRoutes } from './connections.js';
import { claudeAuthRoutes } from './claude-auth.js';
import { phoneRoutes } from './phone.js';
import { authRoutes } from './auth.js';
import { fileRoutes } from './files.js';
import { gitRoutes } from './git.js';
import { modelRoutes } from './model.js';
import { modelChangeRoutes } from './model-change.js';
import { changeRequestRoutes } from './change-requests.js';
import { devChangeRoutes } from './dev-changes.js';
import { guidedValidationRoutes } from './guided-validation.js';
import { appExplorerRoutes } from './app-explorer.js';
import { githubRoutes } from './github.js';
import { mergeGateRoutes } from './merge-gate.js';
import { homeRoutes } from './home.js';
import { desktopRoutes } from './desktop.js';
import { startRoutes } from './start.js';
import { pageRoutes } from './pages.js';
import { prShotRoutes } from './prshots.js';
import { rankingRoutes } from './ranking.js';
import { rosterRoutes } from './roster.js';
import { searchRoutes } from './search.js';
import { teamRoutes } from './teams.js';
import { deliverableRoutes } from './deliverables.js';
import { processMapRoutes } from './process-map.js';
import { processesRoutes } from './processes.js';
import { serviceRoutes } from './services.js';
import { studioRoutes } from './studio.js';
import { wizardRoutes } from './wizard.js';
import { briefRoutes } from './brief.js';
import { sourceFolderRoutes } from './source-folder.js';
import { toolkitRoutes } from './toolkit.js';
import { notifyTeamsRoutes } from './notify-teams.js';
import { keepAwakeRoutes } from './keep-awake.js';
import { projectRunRoutes } from './project-run.js';
import { mobileRoutes } from './mobile.js';
import { phoneAccessRoutes } from './phone-access.js';
import { budgetRoutes } from './budget.js';
import { evidenceRoutes } from './evidence.js';
import { progressRoutes } from './progress.js';
import { businessStatusRoutes } from './business-status.js';
import { perfRoutes } from './perf.js';
import { testlabRoutes } from './testlab.js';
import { projectRoutes } from './projects.js';
import { firstRunRoutes } from './first-run.js';
import { firstRunFixRoutes } from './first-run-fix.js';
import { testingRoutes } from './testing.js';
import { stuckRoutes } from './stuck.js';
import { autonomyPolicyRoutes } from './autonomy-policy.js';
import { asksRoutes } from './asks.js';
import { signoffRoutes } from './signoff.js';
import { stageRoutes } from './stage.js';
import { branchAheadRoutes } from './branch-ahead.js';
import { localMergeRoutes } from './local-merge.js';
import { expertRoutes } from './expert.js';
import { expertChecksRoutes } from './expert-checks.js';
import { expertCreateRoutes } from './expert-create.js';
import { expertReadyRoutes } from './expert-ready.js';
import { mendixAppsRoutes } from './mendix-apps.js';
import { expertLockInRoutes } from './expert-lockin.js';
import { decisionRoutes } from './decisions.js';
import { dispatchRoutes } from './dispatch.js';
import { followThroughRoutes } from './followthrough.js';
import { changeAnswerRoutes } from './change-answer.js';
import { questionsRoutes } from './questions.js';
import { versionRoutes } from './version.js';
import { portfolioRoutes } from './portfolios.js';
import { profileRoutes } from './profiles.js';
import { teamSourceRoutes } from './team-sources.js';
import { designRoutes } from './design.js';
import { marketplaceRoutes } from './marketplace.js';
import { designImportRoutes } from './design-import.js';
import { adoptFromRoutes } from './adopt-from.js';
import { walkthroughRoutes } from './walkthroughs.js';
import { securityRoutes } from './security.js';
import { pushCheckRoutes } from './push-check.js';
import { teamServerRoutes } from './team-server.js';
import { dataImpactRoutes } from './data-impact.js';
import { csrfRoutes } from './csrf.js';
import { phaseRoutes } from './phases.js';

export const routes: readonly Route[] = [
  // Anyone.
  authRoutes.login,
  authRoutes.loginOptions,
  authRoutes.join,
  authRoutes.claimable,
  authRoutes.claim,
  authRoutes.link,
  authRoutes.logout,
  pageRoutes.health,
  pageRoutes.assets,
  pageRoutes.login,
  pageRoutes.claim,
  pageRoutes.join,
  pageRoutes.favicon,
  // The phone version's manifest, service worker and icons (a browser fetches them without cookies).
  mobileRoutes.manifest,
  mobileRoutes.worker,
  mobileRoutes.icons,
  // Signed in.
  authRoutes.whoami,
  csrfRoutes.token,
  agentRoutes.models,
  fileRoutes.whiteboardFile,
  fileRoutes.termDrop,
  fileRoutes.changedFile,
  fileRoutes.docs,
  searchRoutes.search,
  serviceRoutes.forwards,
  githubRoutes.github,
  mergeGateRoutes.view,
  mergeGateRoutes.review,
  mergeGateRoutes.override,
  mergeGateRoutes.protection,
  gitRoutes.graph,
  modelRoutes.refs,
  modelRoutes.tree,
  modelRoutes.doc,
  modelRoutes.mdl,
  modelRoutes.changes,
  modelChangeRoutes.list,
  modelChangeRoutes.create,
  changeRequestRoutes.list,
  changeRequestRoutes.create,
  devChangeRoutes.list,
  devChangeRoutes.cancel,
  devChangeRoutes.supersede,
  devChangeRoutes.retry,
  devChangeRoutes.link,
  devChangeRoutes.policy,
  guidedValidationRoutes.view,
  guidedValidationRoutes.mark,
  appExplorerRoutes.explorer,
  analysisRoutes.report,
  analysisRoutes.backfill,
  analysisRoutes.summary,
  analysisRoutes.judge,
  rankingRoutes.report,
  auditRoutes.page,
  auditRoutes.export,
  auditRoutes.settings,
  incidentRoutes.list,
  incidentRoutes.create,
  incidentRoutes.settings,
  // Before incidentRoutes.one, whose prefix would take it.
  incidentBulkRoutes.resolve,
  incidentRoutes.one,
  incidentRoutes.testMode,
  testlabRoutes.view,
  testlabRoutes.start,
  testlabRoutes.run,
  perfRoutes.longTask,
  perfRoutes.stalls,
  perfRoutes.profile,
  perfRoutes.profiles,
  evidenceRoutes.trace,
  flowRoutes.list,
  homeRoutes.stats,
  notifyTeamsRoutes.view,
  notifyTeamsRoutes.save,
  notifyTeamsRoutes.test,
  keepAwakeRoutes.view,
  keepAwakeRoutes.save,
  projectRunRoutes.view,
  projectRunRoutes.preview,
  projectRunRoutes.act,
  projectRunRoutes.restartView,
  projectRunRoutes.restart,
  versionRoutes.version,
  projectRoutes.project,
  budgetRoutes.view,
  budgetRoutes.office,
  budgetRoutes.fx,
  budgetRoutes.action,
  budgetRoutes.estimate,
  homeRoutes.overview,
  firmRoutes.view,
  firmRoutes.engagement,
  firmRoutes.status,
  firmRoutes.defaults,
  firmRoutes.estimate,
  firmRoutes.report,
  firmRoutes.action,
  prShotRoutes.checks,
  prShotRoutes.file,
  rosterRoutes.view,
  rosterRoutes.standup,
  rosterRoutes.action,
  chatterRoutes.page,
  phoneRoutes.send,
  phoneRoutes.state,
  phoneRoutes.reads,
  phoneRoutes.markRead,
  mobileRoutes.me,
  mobileRoutes.reauth,
  mobileRoutes.act,
  mobileRoutes.status,
  desktopRoutes.status,
  desktopRoutes.liveapp,
  // Home (start.ts): every project at a glance.
  startRoutes.view,
  mobileRoutes.push,
  mobileRoutes.phones,
  phoneAccessRoutes.view,
  phoneAccessRoutes.save,
  teamRoutes.page,
  teamRoutes.labels,
  deliverableRoutes.deliverables,
  processMapRoutes.pins,
  processesRoutes.view,
  progressRoutes.view,
  progressRoutes.acceptance,
  progressRoutes.draft,
  progressRoutes.act,
  businessStatusRoutes.view,
  testingRoutes.view,
  testingRoutes.prereqs,
  testingRoutes.fixPrereq,
  testingRoutes.change,
  testingRoutes.run,
  testingRoutes.runner,
  testingRoutes.runnerGet,
  testingRoutes.switches,
  testingRoutes.setSwitches,
  stuckRoutes.view,
  stuckRoutes.act,
  stuckRoutes.settings,
  stuckRoutes.setSettings,
  autonomyPolicyRoutes.view,
  autonomyPolicyRoutes.set,
  asksRoutes.view,
  asksRoutes.act,
  signoffRoutes.act,
  stageRoutes.fix,
  branchAheadRoutes.view,
  branchAheadRoutes.review,
  localMergeRoutes.view,
  localMergeRoutes.confirm,
  localMergeRoutes.review,
  localMergeRoutes.merge,
  // Expert mode's proof strip (server/expert/).
  expertRoutes.proof,
  ...Object.values(expertLockInRoutes),
  // Expert mode's background checks: Send to session, run now (server/expert-checks/).
  expertChecksRoutes.send,
  expertChecksRoutes.run,
  decisionRoutes.view,
  decisionRoutes.act,
  dispatchRoutes.view,
  dispatchRoutes.act,
  followThroughRoutes.view,
  followThroughRoutes.act,
  changeAnswerRoutes.detail,
  changeAnswerRoutes.change,
  questionsRoutes.view,
  questionsRoutes.refresh,
  questionsRoutes.answer,
  questionsRoutes.draft,
  questionsRoutes.send,
  questionsRoutes.import,
  questionsRoutes.export,
  // Portfolios and their company brains (portfolios/).
  portfolioRoutes.view,
  portfolioRoutes.act,
  portfolioRoutes.context,
  portfolioRoutes.changes,
  portfolioRoutes.card,
  // Agent profiles and Hire from your agents (profiles/).
  profileRoutes.view,
  profileRoutes.act,
  teamSourceRoutes.list,
  // Client design systems: versions, project bindings, the Design gallery and its ✋ card (design/).
  designImportRoutes.view,
  designImportRoutes.act,
  designRoutes.view,
  designRoutes.choices,
  designRoutes.needs,
  designRoutes.file,
  designRoutes.act,
  // Add from the Mendix Marketplace (server/marketplace/): the requests, the PM's approve/decline/path, a package file.
  marketplaceRoutes.view,
  marketplaceRoutes.action,
  marketplaceRoutes.upload,
  // Start from another app: what a client's apps offer a new project, and what a project adopted (adopt-from/).
  adoptFromRoutes.sources,
  adoptFromRoutes.record,
  // Walkthrough videos of each app’s workflows, on the Walkthroughs page (walkthroughs/).
  walkthroughRoutes.view,
  walkthroughRoutes.file,
  walkthroughRoutes.act,
  // The security baseline and the mx check gate, on App Insights › Security (security-gate/).
  securityRoutes.view,
  securityRoutes.act,
  pushCheckRoutes.view,
  pushCheckRoutes.reconcile,
  teamServerRoutes.view,
  teamServerRoutes.act,
  dataImpactRoutes.view,
  dataImpactRoutes.act,
  phaseRoutes.view,
  phaseRoutes.act,
  // Expert mode: the session screen, its preview's choices, starting the session, opening a folder (expert/).
  // The Expert wizard: its pin choices and Create and open session (expert/create.ts).
  expertCreateRoutes.setupInfo,
  expertCreateRoutes.create,
  expertRoutes.view,
  expertRoutes.choices,
  expertRoutes.session,
  expertRoutes.open,
  expertReadyRoutes.check,
  expertReadyRoutes.fix,
  // ☁️ My Mendix apps: the account's apps, the pick of who you are, Clone from Team Server (mendix-apps/).
  mendixAppsRoutes.list,
  mendixAppsRoutes.me,
  mendixAppsRoutes.clone,
  wizardRoutes.wizard,
  briefRoutes.brief,
  sourceFolderRoutes.sourceFolder,
  toolkitRoutes.toolkit,
  connectionsRoutes.connections,
  // 🔑 Claude for agents (claude-auth.ts): read by Needs you, changed from Connections.
  claudeAuthRoutes.view,
  claudeAuthRoutes.change,
  // 🚀 First-run setup: its page and its calls (first-run.ts).
  firstRunFixRoutes.api,
  firstRunRoutes.api,
  firstRunRoutes.page,
  studioRoutes.info,
  studioRoutes.sync,
  studioRoutes.open,
  pageRoutes.office,
  startRoutes.page,
  pageRoutes.home,
  pageRoutes.clients,
  pageRoutes.firm,
  pageRoutes.lite,
  pageRoutes.pixel,
  mobileRoutes.page,
  pageRoutes.docs,
  pageRoutes.bundle,
];
