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
  errorForbidden: 'You are not allowed to do this.',
  errorGithubAuth: 'GitHub refused the token. Check that it can read and write {{repo}}.',
  errorGithubNotFound: "GitHub can't find {{repo}} or branch {{branch}}.",
  errorInvalid: 'The page has errors: {{summary}}',
  errorNotFound: 'No page {{slug}}.',
  errorPastTime: 'Pick a time in the future.',
  errorRateLimited: "GitHub's rate limit is reached. Try again after {{time}}.",
  errorReadOnly: "This server can't write files. Edit locally, or set the github option.",
  errorSchedulingOff: 'Scheduling is not enabled.',
  errorStale: 'This page was changed since you opened it. Reload to see the latest.',
  errorTooLarge: 'Images can be at most {{size}}.',
  errorUnauthorized: 'Unauthorized',
  errorUpstream: "GitHub didn't answer. Try again.",
  errorWriteDenied: "This server isn't allowed to write {{path}}. Check the folder's permissions.",
  statusUnreadable: 'Unreadable',
  actionDiscard: 'Discard',
  actionPublish: 'Publish',
  actionSave: 'Save',
  actionSchedule: 'Schedule',
  actionUnschedule: 'Unschedule',
  altText: 'Alt text',
  blockedChanged:
    'It was due to go live, but the live page was changed after it was scheduled. Review it, then publish or schedule again.',
  blockedInvalid:
    'It was due to go live, but it is no longer valid: {{summary}}. Fix it, then publish or schedule again.',
  cancel: 'Cancel',
  changes: 'Changes',
  chooseFile: 'Choose {{file}}',
  chooseFromMedia: 'Choose from media',
  or: 'or',
  close: 'Close',
  compare: 'Compare:',
  conflict: 'This page was changed since you opened it. Reload to see the latest.',
  content: 'Content',
  couldNotLoadVersion: 'Could not load this version.',
  couldNotLoadVersions: 'Could not load versions.',
  created: 'Created: ',
  custom: 'Custom',
  diffAdded: 'added',
  diffChanged: 'changed',
  diffItem: 'Item {{n}} ({{status}})',
  diffRemoved: 'removed',
  discardConfirm: "Discard this draft? It can't be undone.",
  discardConfirmUnsaved:
    "Discard this draft? It can't be undone, and your unsaved changes are lost too.",
  discardHeading: 'Discard draft?',
  discardDraft: 'Discard draft',
  draftBanner: 'Draft — not published yet. Last saved by {{by}}.',
  draftDiscarded: 'Draft discarded.',
  draftRemoved: 'Draft removed: it matches the published page.',
  draftSaved: 'Draft saved.',
  draftUnreadableAction: 'This draft cannot be read. Discard it or save over it.',
  edit: 'Edit',
  everythingPublished: 'Everything is published',
  failed: '{{action}} failed ({{status}}).',
  failedOffline: '{{action}} failed. Check your connection and try again.',
  fit: 'Fit',
  fixFields: 'Please fix the highlighted fields.',
  focalPoint: 'Set the focal point: click the part of the image to keep in view',
  focalPointTitle: 'Click to set the focal point',
  height: 'Height',
  hidePreview: 'Hide live preview',
  language: 'Language',
  imageNotFound: 'Image not found',
  imageTooLarge: 'The image is larger than {{mb}} MB.',
  invalidBody: 'Invalid request body.',
  lastModified: 'Last Modified: ',
  linkSuggestions: 'Pages and links',
  linkTargetsOther: 'Other',
  linkTargetsPages: 'Pages',
  leave: 'You have unsaved changes. Leave this page and lose them?',
  leaveConfirm: 'Leave anyway',
  leaveHeading: 'Leave without saving?',
  livePreview: 'Live preview',
  loading: 'Loading…',
  noChanges: 'No changes to save.',
  noteTooLong: 'Keep the note under {{max}} characters.',
  noDifferences: 'No differences.',
  noImage: 'No image',
  mediaLoadFailed: 'Could not load the media.',
  noImages: 'No images uploaded yet.',
  nothingToSchedule: 'Nothing to schedule: this is already the live page.',
  noPreviewURL: 'No preview URL is configured.',
  notAllowed: 'You are not allowed to do this.',
  notCommitted: 'Not committed',
  notScheduling: 'Scheduling is not enabled.',
  noVersions: 'No committed versions yet.',
  openNewWindow: 'Open in new window (saved content)',
  openNewWindowTitle: 'Open in new window (shows saved content)',
  openPage: 'Open the page in a new window (without unsaved changes)',
  openPageTitle: 'Open the page in a new window (shows the site without unsaved changes)',
  orphaned:
    'The page file has content that no section or field in the code shows (renamed?): {{paths}}. It is kept in the file, untouched.',
  page: 'Page',
  pageNotFound: 'Page not found',
  name: 'Name',
  components: 'Components',
  pagesUnpublished_one: '{{count}} page has unpublished changes',
  pagesUnpublished_other: '{{count}} pages have unpublished changes',
  preview: 'Preview',
  previewStaysOnPage: 'The preview stays on this page. Open the site to follow links.',
  publish: 'Publish…',
  publishAt: 'Publish at',
  publishChangedWhileRunning: 'A page changed while publishing. The next run will retry.',
  publishedGit: 'Published. The site updates when the host finishes rebuilding (a few minutes).',
  publishedLocal:
    "Published to this copy's content files. Commit them and deploy to put the page live.",
  publishNote: 'What did you change?',
  publishNoteHelp: "This describes the change in the page's history.",
  publishNotePlaceholder: 'Updated opening hours',
  publishNow: 'Publish now',
  publishThisChange: 'Publish this change',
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
  savedPage: 'Saved page',
  saveDraft: 'Save draft',
  saveDraftTooltip: 'Keeps your changes without publishing them',
  schedule: 'Schedule',
  scheduled: 'Scheduled',
  scheduledFor: 'Scheduled for {{when}}.',
  scheduledStatus: 'Scheduled · {{when}}',
  seo: 'SEO',
  showingVersion: 'Showing the version from {{date}}. Save draft or publish to restore it.',
  showPreview: 'Show live preview',
  someone: 'someone',
  stay: 'Stay on this page',
  stale: 'The live page was changed outside the editor after this draft was started.',
  status: 'Status',
  statusDraft: 'Draft',
  statusNeedsReview: 'Needs review',
  statusPublished: 'Published',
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
  versionNotFound: 'Version not found',
  versionNotInHistory: 'This version is not in the page history.',
  themeDark: 'Dark',
  themeDefault: 'Default',
  themeLabel: 'Theme',
  themeLight: 'Light',
  versions: 'Versions',
  width: 'Width',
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
