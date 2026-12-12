// Typed wrappers around the Tauri commands in src-tauri/src/commands.rs.
import { invoke } from '@tauri-apps/api/core'
import { dateLocale } from './i18n'
import { localIso } from './dueWeek'
import type { Locale, MessageKey, Translate } from './i18n'

export interface Project {
  id: number
  name: string
  slug: string
  description: string
  color: string
  icon: string
  created_at: string
  updated_at: string
  archived_at: string | null
}

export interface ProjectSummary extends Project {
  task_count: number
  done_count: number
  overdue_count: number
}

export interface Status {
  id: number
  project_id: number
  name: string
  color: string
  position: number
  is_done: boolean
}

export interface Task {
  id: number
  project_id: number
  status_id: number
  title: string
  body_md: string
  priority: number
  due_at: string | null
  position: number
  created_by: string
  created_at: string
  updated_at: string
  archived_at: string | null
  branch: string | null
  /** Set for subtasks (one level deep). */
  parent_id: number | null
  child_order: number
  /** When the task started waiting on someone else (e.g. the client); null when it isn't pending. */
  pending_since: string | null
}

export interface PendingResult {
  task: Task
  /** Why the Azure work item didn't follow, if it didn't. The task is marked anyway. */
  azure_warning: string | null
}

export interface Board {
  project: Project
  statuses: Status[]
  tasks: Task[]
}

/** The Azure work item an analysis note is about. */
export interface AnalysisTarget {
  task_id: number
  title: string
  org: string
  id: number
  url: string
  acceptance_md: string
  risk_md: string
}

export interface AzureFieldChange {
  field: string
  label: string
  current_md: string
  new_md: string
}

/** What sending an analysis to Azure would change; `rev` guards against overwriting newer edits. */
export interface AzureUpdatePreview {
  org: string
  id: number
  title: string
  url: string
  rev: number
  changes: AzureFieldChange[]
  skipped: string[]
}

/** A file the import downloaded from a work item (an Azure attachment or pasted image). */
export interface ExternalFile {
  external_id: string
  /** null once the file was removed from the task */
  attachment_id: number | null
}

export interface Attachment {
  id: number
  project_id: number
  task_id: number | null
  original_name: string
  sha256: string
  size: number
  added_by: string
  created_at: string
}

export interface AttachOutcome {
  path: string
  attachment: Attachment | null
  error: string | null
}

export interface Note {
  id: number
  project_id: number | null
  title: string
  body_md: string
  /** A path like "product/ideas"; empty for none. */
  folder: string
  pinned: boolean
  /** Opens read-only in the preview until unlocked. */
  locked: boolean
  created_at: string
  updated_at: string
}

export interface GitHubAccount {
  login: string
  source: 'env' | 'saved' | 'gh_cli'
  private_repos: boolean
}

/** An Azure Boards work item you were @mentioned in but don't own. */
/** Something on GitHub or Azure DevOps that needs you: a review, a reply, or your build failing. */
export interface WaitingItem {
  kind: 'review' | 'changes' | 'failed'
  title: string
  /** owner/repo on GitHub, project/repo on Azure DevOps. */
  repo: string
  number: number | null
  url: string
  by: string | null
  at: string
}

/** A GitHub issue or pull request that @mentions you. */
export interface GitHubMention {
  repo: string
  number: number
  title: string
  url: string
  by: string
  at: string
  pull_request: boolean
}

export interface Mention {
  org: string
  id: number
  project: string
  kind: string
  state: string
  title: string
  url: string
  by: string
  at: string
  snippet: string
}

export interface RepoOwner {
  login: string
  org: boolean
}

/** A repository to create on GitHub (starter files are ignored when publishing). */
export interface NewRepo {
  owner: string
  name: string
  description: string
  private: boolean
  readme: boolean
  gitignore: string | null
  license: string | null
}

export interface ImportMapping {
  org: string
  project: string
  fjord_project_id: number
  /** An Azure team in the project; empty imports the whole project. */
  team?: string
}

/** An Azure team whose board has open work items assigned to you. */
export interface AzureTeam {
  project: string
  name: string
  /** How many of your open work items are on its board. */
  tasks: number
}

export interface ImportSettings {
  enabled: boolean
  mappings: ImportMapping[]
  /** Also import finished items changed in the last N days (0 = open items only). */
  closed_days: number
  /** Azure field with the risk description, e.g. Custom.RiskDescription; empty finds one named "risk". */
  risk_field: string
  /** Download attachments and pasted images to the task. */
  download_files: boolean
  /** Beta: send an analysis's acceptance criteria and risk to the work item. */
  write_back: boolean
  /** The Azure state that means pending; empty turns the sync off. */
  pending_state: string
  /** Off by default: column moves and pending send the work item's new state to Azure. */
  write_states?: boolean
}

/** What "Use Azure states as columns" did. */
export interface StateColumnsReport {
  added: string[]
  placed: number
}

export interface WorkItemComment {
  author: string
  created: string
  text_md: string
}

export interface ExternalLink {
  task_id: number
  source: string
  external_id: string
  url: string
  imported_at: string
  analyzed_at: string | null
}

export interface ImportReport {
  created: Task[]
  updated: number
  updated_tasks: Task[]
  unchanged: number
  unmapped: number
  regrouped: number
  closed: number
  /** Attachments and pasted images downloaded from the work items. */
  files: number
}

export interface DeviceLogin {
  user_code: string
  verification_uri: string
  interval: number
  expires_in: number
}

export type DevicePoll =
  | { status: 'pending' }
  | { status: 'slow_down'; interval: number }
  | { status: 'done'; account: GitHubAccount }
  | { status: 'expired' }
  | { status: 'denied' }

export interface AzureAccount {
  org: string
  user: string
  source: 'env' | 'saved' | 'cli'
}

/** Where a linked repository's pull requests live, for links and labels. */
export function remoteOf(repo: ProjectRepo | null | undefined): { kind: 'github' | 'azure'; label: string; url: string } | null {
  if (!repo) return null
  if (repo.github_owner && repo.github_repo) {
    return { kind: 'github', label: `${repo.github_owner}/${repo.github_repo}`, url: `https://github.com/${repo.github_owner}/${repo.github_repo}` }
  }
  if (repo.azure_org && repo.azure_project && repo.azure_repo) {
    const enc = encodeURIComponent
    return {
      kind: 'azure',
      label: `${repo.azure_project}/${repo.azure_repo}`,
      url: `https://dev.azure.com/${enc(repo.azure_org)}/${enc(repo.azure_project)}/_git/${enc(repo.azure_repo)}`,
    }
  }
  return null
}

export interface LinkTarget {
  kind: 'project' | 'task' | 'note'
  id: number
  label: string
  project_id: number | null
  done: boolean
}

export interface Activity {
  id: number
  project_id: number | null
  task_id: number | null
  actor: string
  action: string
  subject: string
  detail: string | null
  created_at: string
}

export interface SearchHit {
  kind: 'task' | 'note' | 'file'
  ref_id: number
  project_id: number | null
  title: string
  snippet: string
}

export interface ProjectRepo {
  project_id: number
  path: string
  github_owner: string | null
  github_repo: string | null
  azure_org: string | null
  azure_project: string | null
  azure_repo: string | null
  auto_move: boolean
}

export interface GitBranch {
  name: string
  sha: string
  current: boolean
  upstream: string | null
  ahead: number
  behind: number
}

export interface GitCommit {
  sha: string
  author: string
  date: string
  subject: string
}

export interface GitOverview {
  repo: ProjectRepo
  current_branch: string
  default_branch: string | null
  dirty: boolean
  branches: GitBranch[]
  commits: GitCommit[]
}

export type Checks = 'none' | 'pending' | 'success' | 'failure'

export interface PullRequest {
  number: number
  title: string
  state: 'open' | 'closed' | 'merged'
  draft: boolean
  url: string
  author: string
  head: string
  base: string
  head_sha: string
  updated_at: string
  checks: Checks
  /** Only looked up for open pull requests. */
  review?: 'none' | 'required' | 'approved' | 'changes_requested'
}

export interface LinkedPullRequest extends PullRequest {
  task_id: number | null
  /** Every task linked to this PR's branch. */
  task_ids: number[]
}

export interface SyncReport {
  pull_requests: LinkedPullRequest[]
  completed: Task[]
}

export interface StartedBranch {
  task: Task
  branch: string
  created: boolean
}

/** What a task window asks the main window to show. */
export type MainNav =
  | { kind: 'note'; id: number; project_id: number | null }
  | { kind: 'task'; project_id: number; task_id: number }
  | { kind: 'project'; id: number }

export interface NewProject {
  name: string
  locale?: string
  description?: string
  color?: string
  icon?: string
  /** 'azure': New, Active, Resolved, Closed. Otherwise To do, In progress, Done. */
  columns?: ColumnTemplate
}

export type ColumnTemplate = 'fjord' | 'azure'

export interface TaskPatch {
  title?: string
  body_md?: string
  priority?: number
  /** `null` clears the due date; omit to keep it. */
  due_at?: string | null
}

export const api = {
  actor: () => invoke<string>('actor'),
  changeCounter: () => invoke<number>('change_counter'),
  listProjects: (includeArchived = false) => invoke<ProjectSummary[]>('list_projects', { includeArchived }),
  createProject: (input: NewProject) => invoke<Project>('create_project', { input }),
  updateProject: (id: number, patch: Partial<NewProject>) => invoke<Project>('update_project', { id, patch }),
  archiveProject: (id: number, archived: boolean) => invoke<Project>('archive_project', { id, archived }),
  getBoard: (projectId: number) => invoke<Board>('get_board', { projectId }),
  getTask: (id: number) => invoke<Task>('get_task', { id }),
  openTaskWindow: (taskId: number, title: string) => invoke<void>('open_task_window', { taskId, title }),
  navigateMain: (nav: MainNav) => invoke<void>('navigate_main', { nav }),
  createTask: (input: { project_id: number; title: string; status_id?: number; priority?: number; due_at?: string; parent_id?: number }) =>
    invoke<Task>('create_task', { input }),
  updateTask: (id: number, patch: TaskPatch) => invoke<Task>('update_task', { id, patch }),
  moveTask: (id: number, statusId: number, beforeTaskId: number | null = null) =>
    invoke<Task>('move_task', { id, statusId, beforeTaskId }),
  moveTaskToProject: (id: number, projectId: number, statusId: number | null = null) =>
    invoke<Task>('move_task_to_project', { id, projectId, statusId }),
  /** Makes the task a subtask of `parentId`, or a regular task with null. */
  setTaskParent: (id: number, parentId: number | null) => invoke<Task>('set_task_parent', { id, parentId }),
  archiveTask: (id: number, archived: boolean) => invoke<Task>('archive_task', { id, archived }),
  deleteTask: (id: number) => invoke<void>('delete_task', { id }),
  deleteProject: (id: number) => invoke<void>('delete_project', { id }),
  deleteNote: (id: number) => invoke<void>('delete_note', { id }),
  renameUser: (name: string, rewriteHistory: boolean) => invoke<string>('rename_user', { name, rewriteHistory }),
  listArchivedTasks: (projectId: number) => invoke<Task[]>('list_archived_tasks', { projectId }),
  listDueTasks: (until: string) => invoke<Task[]>('list_due_tasks', { until }),
  listPendingTasks: () => invoke<Task[]>('list_pending_tasks'),
  setTaskPending: (id: number, pending: boolean) => invoke<PendingResult>('set_task_pending', { id, pending }),
  listSubtasks: (taskId: number) => invoke<Task[]>('list_subtasks', { taskId }),
  listBranches: (projectId: number) => invoke<string[]>('list_branches', { projectId }),
  linkTaskBranch: (taskId: number, branch: string | null) => invoke<Task>('link_task_branch', { taskId, branch }),
  taskExternalLink: (taskId: number) => invoke<ExternalLink | null>('task_external_link', { taskId }),
  azureDiscussion: (taskId: number) => invoke<WorkItemComment[] | null>('azure_discussion', { taskId }),
  moveSubtask: (id: number, index: number) => invoke<Task[]>('move_subtask', { id, index }),
  createStatus: (projectId: number, name: string, color: string | null, isDone: boolean) =>
    invoke<Status>('create_status', { projectId, name, color, isDone }),
  updateStatus: (id: number, patch: { name?: string; color?: string; is_done?: boolean }) =>
    invoke<Status>('update_status', { id, patch }),
  moveStatus: (id: number, index: number) => invoke<Status[]>('move_status', { id, index }),
  deleteStatus: (id: number) => invoke<void>('delete_status', { id }),
  listAttachments: (projectId: number, taskId: number | null = null) =>
    invoke<Attachment[]>('list_attachments', { projectId, taskId }),
  attachFiles: (projectId: number, taskId: number | null, paths: string[]) =>
    invoke<AttachOutcome[]>('attach_files', { projectId, taskId, paths }),
  detachFile: (id: number) => invoke<void>('detach_file', { id }),
  openAttachment: (id: number) => invoke<void>('open_attachment', { id }),
  analysisAzureTarget: (noteId: number) => invoke<AnalysisTarget | null>('analysis_azure_target', { noteId }),
  /** Beta: reply in the work item's Discussion; returns the comment as Azure saved it. */
  replyAzureDiscussion: (taskId: number, text: string) => invoke<WorkItemComment>('reply_azure_discussion', { taskId, text }),
  azureUpdatePreview: (noteId: number) => invoke<AzureUpdatePreview>('azure_update_preview', { noteId }),
  azureUpdateApply: (noteId: number, rev: number, changes: AzureFieldChange[]) => invoke<number>('azure_update_apply', { noteId, rev, changes }),
  externalFiles: (taskId: number) => invoke<ExternalFile[]>('external_files', { taskId }),
  previewAttachment: (id: number) => invoke<string | null>('preview_attachment', { id }),
  listNotes: (projectId: number) => invoke<Note[]>('list_notes', { projectId }),
  addNote: (projectId: number, title: string, bodyMd: string) => invoke<Note>('add_note', { projectId, title, bodyMd }),
  updateNote: (id: number, title: string, bodyMd: string) => invoke<Note>('update_note', { id, title, bodyMd }),
  search: (query: string) => invoke<SearchHit[]>('search', { query }),
  listAllNotes: (freeOnly = false) => invoke<Note[]>('list_all_notes', { freeOnly }),
  createNote: (projectId: number | null, title: string, bodyMd: string) => invoke<Note>('create_note', { projectId, title, bodyMd }),
  getNote: (id: number) => invoke<Note>('get_note', { id }),
  moveNote: (id: number, projectId: number | null) => invoke<Note>('move_note', { id, projectId }),
  setNoteFolder: (id: number, folder: string) => invoke<Note>('set_note_folder', { id, folder }),
  setNotePinned: (id: number, pinned: boolean) => invoke<Note>('set_note_pinned', { id, pinned }),
  setNoteLocked: (id: number, locked: boolean) => invoke<Note>('set_note_locked', { id, locked }),
  createStoryAnalysis: (taskId: number) => invoke<{ note: Note; created: boolean }>('create_story_analysis', { taskId }),
  storyAnalysis: (taskId: number) => invoke<Note | null>('story_analysis', { taskId }),
  analysisTemplate: () => invoke<string>('analysis_template'),
  /** An empty template goes back to the built-in one; returns the template now in use. */
  setAnalysisTemplate: (template: string) => invoke<string>('set_analysis_template', { template }),
  analysisSplitSections: () => invoke<boolean>('analysis_split_sections'),
  setAnalysisSplitSections: (on: boolean) => invoke<void>('set_analysis_split_sections', { on }),
  /** The system print dialog, where "Save as PDF" lives. */
  printPage: () => invoke<void>('print_page'),
  renameNoteFolder: (projectId: number | null, from: string, to: string) => invoke<number>('rename_note_folder', { projectId, from, to }),
  resolveLinks: (texts: string[]) => invoke<(LinkTarget | null)[]>('resolve_links', { texts }),
  backlinks: (kind: LinkTarget['kind'], targetId: number) => invoke<Note[]>('backlinks', { kind, targetId }),
  linkSuggestions: (query: string) => invoke<LinkTarget[]>('link_suggestions', { query }),
  recentActivity: (projectId: number | null, limit = 30) => invoke<Activity[]>('recent_activity', { projectId, limit }),
  loadKeymap: () => invoke<unknown>('load_keymap'),
  dataPaths: () => invoke<{ data: string; keymap: string }>('data_paths'),
  getProjectRepo: (projectId: number) => invoke<ProjectRepo | null>('get_project_repo', { projectId }),
  linkRepo: (projectId: number, path: string) => invoke<ProjectRepo>('link_repo', { projectId, path }),
  unlinkRepo: (projectId: number) => invoke<void>('unlink_repo', { projectId }),
  installedFromStore: () => invoke<boolean>('installed_from_store'),
  azureMentions: () => invoke<Mention[]>('azure_mentions'),
  waitingOnYou: () => invoke<WaitingItem[]>('waiting_on_you'),
  githubMentions: (since: string) => invoke<GitHubMention[]>('github_mentions', { since }),
  addWorkItemTask: (projectId: number, org: string, id: number) => invoke<Task>('add_work_item_task', { projectId, org, id }),
  githubRepoOwners: () => invoke<RepoOwner[]>('github_repo_owners'),
  createGithubRepo: (projectId: number, repo: NewRepo, parent: string) =>
    invoke<ProjectRepo>('create_github_repo', { projectId, repo, parent }),
  publishToGithub: (projectId: number, repo: NewRepo, path: string) =>
    invoke<ProjectRepo>('publish_to_github', { projectId, repo, path }),
  setRepoAutoMove: (projectId: number, autoMove: boolean) => invoke<void>('set_repo_auto_move', { projectId, autoMove }),
  gitOverview: (projectId: number) => invoke<GitOverview>('git_overview', { projectId }),
  /** Opens the repo in an editor (command template); with a task, checks out its branch first. */
  openInEditor: (projectId: number, taskId: number | null, command: string) =>
    invoke<string>('open_in_editor', { projectId, taskId, command }),
  /** Switches the repository back to its main branch; returns the branch name. */
  checkoutDefault: (projectId: number) => invoke<string>('checkout_default', { projectId }),
  /** `name` replaces the suggested branch name; null uses the suggestion. */
  startBranch: (taskId: number, kind: string | null = null, name: string | null = null) =>
    invoke<StartedBranch>('start_branch', { taskId, kind, name }),
  /** [type, name] the task's branch would get; the type is guessed when not given. */
  suggestBranch: (taskId: number, kind: string | null = null) => invoke<[string, string]>('suggest_branch', { taskId, kind }),
  syncPullRequests: (projectId: number) => invoke<SyncReport>('sync_pull_requests', { projectId }),
  openPullRequest: (taskId: number, draft: boolean) => invoke<PullRequest>('open_pull_request', { taskId, draft }),
  openUrl: (url: string) => invoke<void>('open_url', { url }),
  githubAccount: () => invoke<GitHubAccount | null>('github_account'),
  connectGithub: (token: string) => invoke<GitHubAccount>('connect_github', { token }),
  disconnectGithub: () => invoke<void>('disconnect_github'),
  startGithubLogin: () => invoke<DeviceLogin>('start_github_login'),
  pollGithubLogin: () => invoke<DevicePoll>('poll_github_login'),
  connectAzureCli: (org: string) => invoke<AzureAccount>('connect_azure_cli', { org }),
  azureAccount: (org: string) => invoke<AzureAccount | null>('azure_account', { org }),
  connectAzure: (org: string, token: string) => invoke<AzureAccount>('connect_azure', { org, token }),
  disconnectAzure: (org: string) => invoke<void>('disconnect_azure', { org }),
  getImportSettings: () => invoke<ImportSettings>('get_import_settings'),
  setImportSettings: (settings: ImportSettings) => invoke<void>('set_import_settings', { settings }),
  runAzureImport: () => invoke<ImportReport>('run_azure_import'),
  /** Adds a column for each state of the Azure project's work items; only reads from Azure. */
  azureStateColumns: (org: string, project: string, projectId: number, team: string | null = null) =>
    invoke<StateColumnsReport>('azure_state_columns', { org, project, projectId, team }),
  azureMyBoards: (org: string) => invoke<AzureTeam[]>('azure_my_boards', { org }),
}

export function errorMessage(err: unknown): string {
  if (typeof err === 'string') return err
  if (err instanceof Error) return err.message
  return JSON.stringify(err)
}

export function formatBytes(bytes: number): string {
  if (bytes < BYTES_PER_UNIT) return `${bytes} B`
  let value = bytes
  for (let i = 0; i < SIZE_UNITS.length; i++) {
    value /= BYTES_PER_UNIT
    const rounded = value.toFixed(1)
    // Rounding up to 1024.0 means the next unit is the right one to show.
    if (Number(rounded) < BYTES_PER_UNIT || i === SIZE_UNITS.length - 1) {
      return `${rounded} ${SIZE_UNITS[i]}`
    }
  }
  return `${bytes} B`
}

const BYTES_PER_UNIT = 1024
const SIZE_UNITS = ['KB', 'MB', 'GB'] as const

export function relativeTime(iso: string, t: Translate, locale: Locale): string {
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000
  if (seconds < 60) return t('time.now')
  if (seconds < 3600) return t('time.min', { n: Math.floor(seconds / 60) })
  if (seconds < 86400) return t('time.hour', { n: Math.floor(seconds / 3600) })
  return new Date(iso).toLocaleDateString(dateLocale(locale), { day: 'numeric', month: 'short' })
}

export function describeActivity(a: Activity, t: Translate): string {
  const key = `act.${a.action}` as MessageKey
  return t(key, { s: a.subject, d: a.detail ?? '' })
}

export function todayIso(): string {
  return localIso(new Date())
}

export function isOverdue(task: Task, statuses: Status[]): boolean {
  if (!task.due_at) return false
  const done = statuses.find((s) => s.id === task.status_id)?.is_done
  return !done && task.due_at < todayIso()
}
