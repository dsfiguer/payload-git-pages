import type { PageStatus } from './shared/status.js'

/**
 * The plugin's admin and endpoint strings, under the `git-pages` namespace of Payload's i18n
 * (`t('git-pages:saveDraft')`). English only; hosts add languages or override strings through
 * their config's `i18n.translations`. `_one`/`_other` keys pick by `count`.
 */
export const gitPagesEn = {
  slug: 'Slug',
  disabled: 'Site pages are turned off',
  errorBadImage: 'Upload a JPEG, PNG, WebP, AVIF or GIF.',
  errorBadRequest: 'Invalid request body.',
  errorBadSecret: 'The publish-due secret is wrong.',
  errorBranchBusy: 'The branch kept changing while saving. Try again.',
  errorBranchProtected:
    "GitHub's rules for branch {{branch}} refused the commit. Let the token bypass them, or set github.branch to a branch without them.",
  errorForbidden: 'You are not allowed to do this.',
  errorGithubAuth: 'GitHub refused the token. Check that it can read and write {{repo}}.',
  errorGithubNotFound: "GitHub can't find {{repo}} or branch {{branch}}.",
  errorGithubTokenMissing:
    'GitHub is not connected, so nothing can be saved. Set github.token in the plugin options.',
  errorInvalid: 'The page has errors: {{summary}}',
  errorLfsTracked:
    "The repo stores {{path}} with Git LFS, which this plugin can't write. Remove the LFS rule for {{dir}} in .gitattributes.",
  errorNotFound: 'No page {{slug}}.',
  errorPastTime: 'Pick a time in the future.',
  errorRateLimited: "GitHub's rate limit is reached. Try again after {{time}}.",
  errorReadOnly: "This server can't write files. Edit locally, or set the github option.",
  errorSchedulingOff: 'Scheduling is not enabled.',
  errorStale: 'This page was changed since you opened it. Reload to see the latest.',
  errorTooLarge: 'Images can be at most {{size}}.',
  errorTooManyPixels: 'Images can be at most {{megapixels}} megapixels.',
  errorUnauthorized: 'Unauthorized',
  errorUpstream: "GitHub didn't answer. Try again.",
  errorWriteDenied: "This server isn't allowed to write {{path}}. Check the folder's permissions.",
  statusUnreadable: 'Unreadable',
  actionDiscard: 'Discard',
  actionPublish: 'Publish',
  actionSave: 'Save',
  actionSchedule: 'Schedule',
  actionUnschedule: 'Unschedule',
  allVersions: 'All versions',
  altText: 'Alt text',
  blockedChanged:
    'It was due to go live, but the live page was changed after it was scheduled. Review it, then publish or schedule again.',
  blockedInvalid:
    'It was due to go live, but was not published: {{summary}}. Review it, then publish or schedule again.',
  cancel: 'Cancel',
  cancelRestore: 'Drop my changes',
  cancelRestoreBody:
    'The editor goes back to the saved page. What you changed since you restored this version is lost.',
  cancelRestoreHeading: 'Stop restoring this version?',
  changes: 'Changes',
  checkAgain: 'Check again',
  checkingConnection: 'Checking the connection to the site…',
  chooseFile: 'Choose {{file}}',
  chooseFromMedia: 'Choose from media',
  close: 'Close',
  components: 'Components',
  conflict: 'This page was changed since you opened it. Reload to see the latest.',
  content: 'Content',
  couldNotLoadVersion: 'Could not load this version.',
  couldNotLoadVersions: 'Could not load versions.',
  created: 'Created: ',
  currentVersion: 'Current',
  custom: 'Custom',
  diffAdded: 'added',
  diffChanged: 'changed',
  diffItem: 'Item {{n}} ({{status}})',
  diffMoved: 'moved from {{n}}',
  diffMovedChanged: 'changed, moved from {{n}}',
  diffRemoved: 'removed',
  changedBadge: 'Changed',
  changedKey: 'Highlights show what differs from the published page.',
  discardConfirm: "Discard this draft? It can't be undone.",
  discardConfirmUnsaved:
    "Discard this draft? It can't be undone, and your unsaved changes are lost too.",
  discardDraft: 'Discard draft',
  discardHeading: 'Discard draft?',
  draftBanner: 'Draft — not published yet. Last saved by {{by}}.',
  draftDiscarded: 'Draft discarded.',
  draftRemoved: 'Draft removed: it matches the published page.',
  draftSaved: 'Draft saved.',
  draftUnreadableAction: 'This draft cannot be read. Discard it or save over it.',
  edit: 'Edit',
  everythingPublished: 'Everything is published',
  failed: '{{action}} failed ({{status}}).',
  failedAnswer:
    '{{action}} failed: the server sent an unexpected answer. Check that you are still signed in.',
  failedOffline: '{{action}} failed. Check your connection and try again.',
  fit: 'Fit',
  fixFields: 'Please fix the highlighted fields.',
  focalPoint:
    'Set the focal point: click the part of the image to keep in view, or use the arrow keys',
  focalPointTitle: 'Click or use the arrow keys to set the focal point',
  focalPosition: 'Focal point: {{x}}% from the left, {{y}}% from the top.',
  githubCopy: 'This is the copy on this server. It can be older than the one on GitHub.',
  githubMissing: 'GitHub is not connected, so you can view the content but not change it.',
  githubMissingFix:
    'To save, publish or upload images, ask whoever runs this site to set a GitHub token (github.token).',
  githubOffTooltip: 'Off until GitHub is connected',
  githubRefused: 'GitHub refused the token, so you can view the content but not change it.',
  githubRefusedFix:
    'Ask whoever runs this site to check that the token is valid and can read and write {{repo}}.',
  githubStillOff: 'Still not connected to GitHub.',
  height: 'Height',
  hiddenSectionErrors: 'These errors are in sections the site does not show: {{sections}}.',
  hiddenSections:
    'The site does not show these sections, so they are hidden: {{sections}}. Their saved content is kept.',
  hidePreview: 'Hide live preview',
  imageNotFound: 'Image not found',
  imageTooLarge: 'The image is larger than {{mb}} MB.',
  invalidBody: 'Invalid request body.',
  keepEditing: 'Keep editing',
  language: 'Language',
  lastModified: 'Last Modified: ',
  leave: 'You have unsaved changes. Leave this page and lose them?',
  leaveConfirm: 'Leave anyway',
  leaveHeading: 'Leave without saving?',
  linkSuggestions: 'Pages and links',
  linkTargetsOther: 'Other',
  linkTargetsPages: 'Pages',
  livePreview: 'Live preview',
  loading: 'Loading…',
  mediaLoadFailed: 'Could not load the media.',
  moveSection: 'Move {{section}}',
  name: 'Name',
  no: 'No',
  noChanges: 'No changes to save.',
  movedBadge: 'Moved, was {{n}}',
  noDifferences: 'No differences.',
  noImage: 'No image',
  noImages: 'No images uploaded yet.',
  noPreviewURL: 'No preview URL is configured.',
  notAllowed: 'You are not allowed to do this.',
  notCommitted: 'Not committed',
  notConnected:
    'Not connected to the site. The page in the preview did not say which sections it shows.',
  notConnectedGlobal: 'Render it with GitGlobal on its preview page, or call useConnectedSections.',
  notConnectedNoPreview:
    'Not connected to the site, as there is no preview URL. Set preview.url in the plugin options.',
  notConnectedOrigin: 'A site on another origin must list this admin in allowedOrigins.',
  notConnectedPage: 'Render the page with GitPage, or call useConnectedSections.',
  noteTooLong: 'Keep the note under {{max}} characters.',
  nothingToSchedule: 'Nothing to schedule: this is already the live page.',
  notPublicDocuments:
    'Visitors cannot see these documents, so the site leaves them out: {{documents}}. Publish them or check the read access of their collection.',
  notScheduling: 'Scheduling is not enabled.',
  openNewWindow: 'Open the saved draft in a new window',
  openNewWindowTitle: 'Open the saved draft in a new window. Unsaved changes are not shown.',
  openPage: 'Open the published page in a new window',
  openPageTitle: 'Open the published page in a new window',
  or: 'or',
  orphaned:
    'The page file has content that no section or field in the code shows (renamed?): {{paths}}. It is kept in the file. Filling in a field of the same name replaces it.',
  page: 'Page',
  pageNotFound: 'Page not found',
  pagesUnpublished_one: '{{count}} page has unpublished changes',
  pagesUnpublished_other: '{{count}} pages have unpublished changes',
  preview: 'Preview',
  previewStaysOnPage: 'The preview stays on this page. Open the site to follow links.',
  publish: 'Publish…',
  publishAt: 'Publish at',
  publishAtHelp: 'In your time zone, {{zone}}.',
  publishAtTooFar: 'Pick a time before the year 10000.',
  publishChangedWhileRunning: 'A page changed while publishing. The next run will retry.',
  publishedGit: 'Published. The site updates when the host finishes rebuilding (a few minutes).',
  publishedLocal:
    "Published to this copy's content files. Commit them and deploy to put the page live.",
  publishedPage: 'Published page',
  publishNote: 'What did you change?',
  publishNoteHelp: "Optional. Shown in the page's history.",
  publishNotePlaceholder: 'Updated the opening hours',
  publishNow: 'Publish now',
  publishThisChange: 'Publish this change',
  publishTiming: 'When',
  publishTimingLater: 'Later',
  publishTimingLaterHelp: 'Publishes at a time you pick.',
  publishTimingNow: 'Now',
  publishTimingNowHelp: 'Publishes when you confirm.',
  readOnlyNoEdit: 'Read-only: you are not allowed to edit this page.',
  readOnlyScheduled: 'Read-only: this draft is scheduled, so changing it needs publish access.',
  remove: 'Remove',
  replace: 'Replace',
  replacesDraft: 'Saving or publishing the version shown replaces this draft.',
  replaceStale: 'Publishing replaces those changes, in every language.',
  replaceStaleHeading: 'The live page was changed outside the editor',
  responsive: 'Responsive',
  restore: 'Restore',
  restoreBody: 'Your unsaved changes will be replaced by this version.',
  restoreHeading: 'Restore this version?',
  restoreThisVersion: 'Restore this version',
  restoreTooltip: 'Loads this version into the editor; save to keep it',
  saveDraft: 'Save draft',
  saveDraftTooltip: 'Keeps your changes without publishing them',
  schedule: 'Schedule',
  scheduled: 'Scheduled',
  scheduledFor: 'Scheduled for {{when}}.',
  scheduledStatus: 'Scheduled · {{when}}',
  sectionOrder: 'Section order',
  seo: 'SEO',
  showingVersion: 'Showing the version from {{date}}. Save draft or publish to restore it.',
  showingVersionUndated: 'Showing an older version. Save draft or publish to restore it.',
  showPreview: 'Show live preview',
  siteUnreachable:
    'The site did not load, so the editor cannot tell which sections it shows. All sections are shown.',
  someone: 'someone',
  stale: 'The live page was changed outside the editor after this draft was started.',
  status: 'Status',
  statusDraft: 'Draft',
  statusNeedsReview: 'Needs review',
  statusPublished: 'Published',
  stay: 'Stay on this page',
  unauthorized: 'Unauthorized',
  unreadableDraft:
    "This page's draft file can't be read. Save draft replaces it; Discard draft removes it.",
  unreadableLive:
    "This page's file can't be read (a bad hand edit or a merge conflict?), so the form starts empty. Publishing replaces the file.",
  unreadableLiveWithDraft:
    "This page's file can't be read (a bad hand edit or a merge conflict?), so the form starts from the draft. Publishing replaces the file.",
  unschedule: 'Unschedule',
  unscheduled: 'Unscheduled.',
  uploadAnImage: 'Upload an image',
  uploadFailed: 'Could not upload this image. Try again.',
  uploadImage: 'Upload image',
  uploading: 'Uploading…',
  versionAuthor: 'Author',
  versionDescription: 'Description',
  versionNotFound: 'Version not found',
  versionNotInHistory: 'This version is not in the page history.',
  versions: 'Versions',
  versionSaved: 'Saved',
  versionUnreadable: 'The page file of this version cannot be read.',
  versionsNoGit:
    "This server can't use Git, so it can't list versions. Install Git, and check that the server's user owns the repo.",
  versionsNoRepo:
    'This site is not in a Git repo, so it has no versions. Create a repo, then commit {{file}}. Each commit of that file is a version.',
  versionsNotCommitted:
    'No versions yet. Each commit of {{file}} is a version. After you publish, commit that file.',
  versionsNotConnected:
    'This server has no history of {{file}}. Its versions show here once GitHub is connected.',
  versionsNotPublished: 'No versions yet. Publishing creates the first one.',
  versionsUncommitted:
    'The latest changes are not committed, so they are not a version yet. Commit {{file}} to add them.',
  width: 'Width',
  yes: 'Yes',
}

/** A language's strings: every key, so a missing one is a compile error. */
export type GitPagesTranslations = Record<keyof typeof gitPagesEn, string>

/** A key for `t`: plural keys without their `_one`/`_other` suffix. */
export type GitPagesKey = keyof typeof gitPagesEn extends infer Key
  ? Key extends `${infer Base}_${'one' | 'other'}`
    ? Base
    : Key
  : never

export type GitPagesT = (key: GitPagesKey, variables?: Record<string, unknown>) => string

/**
 * Payload's `t` (`req.t`, `i18n.t`, `useTranslation().t`) for this namespace. Payload types `t`
 * to its own keys only.
 */
export const gitPagesT =
  (t: (key: never, variables?: Record<string, unknown>) => string): GitPagesT =>
  (key, variables) =>
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion
    t(`git-pages:${key}` as never, variables)

/** Fills `{{name}}` placeholders; for English messages outside Payload's i18n (logs, tests). */
export const formatMessage = (template: string, variables: Record<string, unknown> = {}): string =>
  template.replace(/\{\{(\w+)\}\}/g, (placeholder, name: string) =>
    name in variables ? String(variables[name]) : placeholder,
  )

/** A page status's label. */
export const STATUS_KEYS: Record<PageStatus, GitPagesKey> = {
  draft: 'statusDraft',
  'needs-review': 'statusNeedsReview',
  'not-committed': 'notCommitted',
  published: 'statusPublished',
  scheduled: 'scheduled',
  unreadable: 'statusUnreadable',
}
