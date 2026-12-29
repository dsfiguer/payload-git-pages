import {
  expect,
  type FrameLocator,
  type Locator,
  type Page,
  type Route,
  test,
} from '@playwright/test'

import { devUser, viewerUser, writerUser } from './helpers/credentials.js'

// The dev server compiles each route on its first visit.
test.setTimeout(180_000)
test.use({ actionTimeout: 60_000, navigationTimeout: 90_000 })

const openEditor = async (
  page: Page,
  slug: string,
  {
    user = devUser,
    waitUntil = 'load',
  }: { user?: typeof devUser; waitUntil?: 'domcontentloaded' | 'load' } = {},
): Promise<void> => {
  await page.goto('/admin/login')
  await page.fill('#field-email', user.email)
  await page.fill('#field-password', user.password)
  await page.click('.form-submit button')
  await page.waitForURL(/\/admin\/?$/)
  await page.goto(`/admin/site-pages/${slug}`, { waitUntil })
}

/** Removes the page's draft, so the next test starts from the live page. */
const removeDraft = async (page: Page, slug: string): Promise<void> => {
  const url = `/api/git-pages/pages/${slug}`
  const { draftSha } = await (await page.request.get(url)).json()
  const response = await page.request.post(`${url}/draft/discard`, {
    data: { expectedDraftSha: draftSha },
  })
  expect(response.ok()).toBe(true)
}

const headingField = (page: Page) => page.locator('input[name$="heading"]').first()

/** Matches the preview's requests for one path of the dev site: the frame's and the probe's. */
const sitePath = (path: string) => (url: URL) => url.pathname === path

/**
 * Moves the page's clock on until `notice` shows, past the editor's waits for the site. Needs
 * `page.clock.install()`.
 */
const skipWaits = async (page: Page, notice: Locator): Promise<void> => {
  await expect(async () => {
    await page.clock.fastForward(5000)
    await expect(notice).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 60_000 })
}

test('an editor publishes a heading and the site shows it', async ({ page }) => {
  const heading = `Published ${Date.now()}`
  await openEditor(page, 'home')
  await headingField(page).fill(heading)
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect(page.getByText(/^Published\b.*\.$/).first()).toBeVisible({ timeout: 60_000 })

  await page.goto('/')

  await expect(page.getByRole('heading', { name: heading })).toBeVisible({ timeout: 60_000 })
})

test('fields stay locked after a discard until the live content is back', async ({ page }) => {
  await openEditor(page, 'about-us')
  const heading = headingField(page)
  const published = await heading.inputValue()
  await heading.fill(`Draft ${Date.now()}`)
  await page.getByRole('button', { name: 'Save draft' }).click()
  const discardButton = page.getByRole('button', { name: 'Discard draft' })
  await expect(discardButton).toBeEnabled({ timeout: 60_000 })

  const editorRequests = '**/admin/site-pages/about-us**'
  const heldRefreshes: Route[] = []
  await page.route(editorRequests, async (route) => {
    if (route.request().headers().rsc) {
      heldRefreshes.push(route)
    } else {
      await route.continue()
    }
  })
  await discardButton.click()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(page.getByText('Draft discarded.')).toBeVisible()

  await expect.poll(() => heldRefreshes.length).toBeGreaterThan(0)
  await expect(heading).toBeDisabled()
  await Promise.all(heldRefreshes.map((route) => route.continue()))
  await page.unroute(editorRequests)
  await expect(heading).toBeEnabled({ timeout: 60_000 })
  await expect(heading).toHaveValue(published)
})

test('the browser Back button asks before dropping unsaved changes', async ({ page }) => {
  const heading = `Unsaved ${Date.now()}`
  const editorUrl = /\/admin\/site-pages\/home$/
  await openEditor(page, '')
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.waitForURL(editorUrl)
  await headingField(page).fill(heading)
  const question = page.getByText('Leave without saving?')

  await page.evaluate(() => window.history.back())
  await expect(question).toBeVisible()
  await page.getByRole('button', { name: 'Stay on this page' }).click()
  await expect(question).toBeHidden()
  await expect(page).toHaveURL(editorUrl)
  await expect(headingField(page)).toHaveValue(heading)

  await page.evaluate(() => window.history.back())
  await page.getByRole('button', { name: 'Leave anyway' }).click()
  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/)
})

test('cancelling a restored version asks before dropping edits made since', async ({ page }) => {
  await openEditor(page, 'home')
  const answer = await page.request.get('/api/git-pages/globals/header/versions')
  const { versions } = await answer.json()
  // A commit that is not in the history of the page's own file, so its date is not known.
  await page.goto(`/admin/site-pages/home?version=${versions[0].id}`)
  await expect(page.getByText('Showing an older version.')).toBeVisible()
  const heading = headingField(page)
  await expect(heading).toHaveValue('Welcome')
  await heading.fill('Edited after the restore')
  const cancelRestore = page.locator('.pb-banner').getByRole('button', { name: 'Cancel' })
  const question = page.getByText('Stop restoring this version?')

  await cancelRestore.click()
  await expect(question).toBeVisible()
  await page.getByRole('button', { name: 'Keep editing' }).click()
  await expect(question).toBeHidden()
  await expect(heading).toHaveValue('Edited after the restore')

  await cancelRestore.click()
  await page.getByRole('button', { name: 'Drop my changes' }).click()
  await expect(page).toHaveURL(/\/admin\/site-pages\/home$/)
  await expect(page.getByText('Showing an older version.')).toBeHidden()
})

test('a version cannot be restored while a save runs', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  const heldSaves: Route[] = []
  await page.route('**/api/git-pages/pages/about-us/draft', (route) => {
    heldSaves.push(route)
  })
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect.poll(() => heldSaves.length).toBe(1)
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  const restore = page.getByRole('button', { name: 'Restore this version' })

  await expect(restore).toBeDisabled()
  await heldSaves[0]?.abort()
  await expect(restore).toBeEnabled()
})

test('a refused schedule keeps the time', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Scheduled ${Date.now()}`)
  const openDialog = page.getByRole('button', { name: 'Publish…' })
  await openDialog.click()
  await page.getByRole('radio', { name: 'Later' }).check()
  await page.getByLabel('Publish at').fill('2020-01-01T09:00')
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Publish this change' })
  await expect(dialog.getByRole('alert')).toHaveText('Pick a time in the future.')
  await expect(dialog.getByLabel('Publish at')).toHaveValue('2020-01-01T09:00')

  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(openDialog).toBeFocused()
})

test('closing the publish dialog returns focus to its button', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  const openDialog = page.getByRole('button', { name: 'Publish…' })
  const dialog = page.getByRole('dialog', { name: 'Publish this change' })

  await openDialog.click()
  await dialog.getByRole('button', { name: 'Cancel' }).click()

  await expect(dialog).toBeHidden()
  await expect(openDialog).toBeFocused()
})

test('the focal point moves with the arrow keys, not with Enter', async ({ page }) => {
  await openEditor(page, 'home')
  const focalPoint = page.getByRole('button', { name: /^Set the focal point/ }).first()
  const dot = focalPoint.locator('.pb-image__dot')
  // Dates show once the page is interactive, so keys are not pressed too early.
  await expect(page.locator('.pb-doc-controls__meta time').first()).not.toBeEmpty()
  await focalPoint.focus()

  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Shift+ArrowUp')
  await expect(dot).toHaveAttribute('style', /left: ?51%; ?top: ?40%/)
  await expect(page.getByRole('status').filter({ hasText: 'Focal point' })).toHaveText(
    'Focal point: 51% from the left, 40% from the top.',
  )
})

test('a version comparison loads images through the admin', async ({ page }) => {
  await openEditor(page, 'home')
  await page.getByLabel('Alt text').first().fill(`A gradient ${Date.now()}`)
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect(page.getByText(/^Published\b.*\.$/).first()).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()

  const images = page.locator('.pb-diff__image')
  await expect(images).toHaveCount(2)
  for (const image of await images.all()) {
    await expect(image).toHaveAttribute('src', '/api/git-pages/media/dev-hero.png')
  }
})

test('a save answered with a page instead of JSON is not called a connection problem', async ({
  page,
}) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  await page.route('**/api/git-pages/pages/about-us/draft', (route) =>
    route.fulfill({ body: '<h1>Sign in</h1>', contentType: 'text/html', status: 200 }),
  )

  await page.getByRole('button', { name: 'Save draft' }).click()

  await expect(page.getByText('Save failed: the server sent an unexpected answer.')).toBeVisible()
})

test('a version that failed to load is loaded when the comparison is picked again', async ({
  page,
}) => {
  await openEditor(page, 'about-us')
  await page.route('**/api/git-pages/pages/about-us/versions/*', (route) => route.abort(), {
    times: 1,
  })
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  const panel = page.getByRole('tabpanel')
  await expect(panel).toHaveText('Could not load this version.')

  await page.locator('.view-version__version-from .rs__control').click()
  await page.getByRole('option', { name: 'Published page' }).click()

  await expect(panel.locator('.pb-diff, .pb-diff__empty')).toBeVisible()
})

test('the arrow keys switch between the Content and SEO tabs', async ({ page }) => {
  await openEditor(page, 'home')
  const contentTab = page.getByRole('tab', { name: 'Content' })
  const seoTab = page.getByRole('tab', { name: 'SEO' })
  // Dates show once the page is interactive, so keys are not pressed too early.
  await expect(page.locator('.pb-doc-controls__meta time').first()).not.toBeEmpty()
  await contentTab.focus()

  await page.keyboard.press('ArrowRight')
  await expect(seoTab).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'SEO' })).toBeVisible()

  await page.keyboard.press('ArrowRight')
  await expect(contentTab).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'Content' })).toBeVisible()
})

test('the preview is sent content only when the content changed', async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener('message', ({ data }) => {
      if (data?.type === 'git-pages:content') {
        document.documentElement.dataset.contentMessages = String(
          Number(document.documentElement.dataset.contentMessages ?? 0) + 1,
        )
      }
    })
  })
  await openEditor(page, 'home')
  const site = page.frameLocator('iframe').locator('html')
  const received = async () => Number(await site.getAttribute('data-content-messages'))
  await expect.poll(received, { timeout: 60_000 }).toBeGreaterThan(0)
  // Longer than the delay the editor collects changes for.
  await page.waitForTimeout(1000)
  const before = await received()

  await page.getByRole('tab', { name: 'SEO' }).click()
  await page.waitForTimeout(1000)
  expect(await received()).toBe(before)

  await page.getByRole('tab', { name: 'Content' }).click()
  await headingField(page).fill(`Previewed ${Date.now()}`)
  await expect.poll(received).toBeGreaterThan(before)
})

test('publishing a scheduled draft again offers its time, not an immediate publish', async ({
  page,
}) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Scheduled ${Date.now()}`)
  const openDialog = page.getByRole('button', { name: 'Publish…' })
  await openDialog.click()
  await page.getByRole('radio', { name: 'Later' }).check()
  await page.getByLabel('Publish at').fill('2990-01-01T09:00')
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()
  await expect(page.getByText(/^Scheduled for /).first()).toBeVisible({ timeout: 60_000 })

  await openDialog.click()

  await expect(page.getByRole('radio', { name: 'Later' })).toBeChecked()
  await expect(page.getByLabel('Publish at')).toHaveValue('2990-01-01T09:00')

  await removeDraft(page, 'about-us')
})

test('a version that could not be loaded cannot be restored', async ({ page }) => {
  await openEditor(page, 'about-us')
  await page.route('**/api/git-pages/pages/about-us/versions/*', (route) => route.abort())
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  await expect(page.getByRole('tabpanel')).toHaveText('Could not load this version.')

  await expect(page.getByRole('button', { name: 'Restore this version' })).toBeDisabled()
})

test.describe('in another time zone than the server', () => {
  test.use({ timezoneId: 'Pacific/Kiritimati' })

  test('the list shows a scheduled time in the zone of the viewer', async ({ page }) => {
    await openEditor(page, 'about-us')
    await headingField(page).fill(`Scheduled ${Date.now()}`)
    await page.getByRole('button', { name: 'Publish…' }).click()
    await page.getByRole('radio', { name: 'Later' }).check()
    await page.getByLabel('Publish at').fill('2990-01-01T09:00')
    await page.getByRole('button', { name: 'Schedule', exact: true }).click()
    await expect(page.getByText(/^Scheduled for /).first()).toBeVisible({ timeout: 60_000 })

    await page.goto('/admin/site-pages')
    const status = page.getByRole('row', { name: /About us/ }).locator('.cell-status')
    await expect(status).toContainText(/Jan 1, 2990.*9:00 AM GMT\+14/)

    await removeDraft(page, 'about-us')
  })
})

test('an editor cannot edit, save or publish a page the site does not render', async ({ page }) => {
  await page.clock.install()
  await page.route(sitePath('/about-us'), (route) =>
    route.fulfill({ body: '<h1>Another site</h1>', contentType: 'text/html' }),
  )
  await openEditor(page, 'about-us')
  await expect(
    page.frameLocator('iframe').getByRole('heading', { name: 'Another site' }),
  ).toBeVisible()

  await skipWaits(page, page.getByText(/^Not connected to the site\./))

  await expect(headingField(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeDisabled()
})

test('a section without a component is hidden and named, the others stay editable', async ({
  page,
}) => {
  // The site's report reaches the editor as if it had no component for the services section.
  await page.addInitScript(() => {
    window.addEventListener(
      'message',
      (event) => {
        const { data, origin, source } = event
        if (data?.type === 'git-pages:connected' && data.sectionIds.includes('services')) {
          event.stopImmediatePropagation()
          const sectionIds = data.sectionIds.filter((id: string) => id !== 'services')
          window.dispatchEvent(
            new MessageEvent('message', { data: { ...data, sectionIds }, origin, source }),
          )
        }
      },
      true,
    )
  })
  await openEditor(page, 'home')

  await expect(
    page.getByText('The site does not show these sections, so they are hidden: 2 · Services list.'),
  ).toBeVisible({ timeout: 60_000 })
  await expect(page.locator('[data-section-panel="services"]')).toHaveCount(0)
  await headingField(page).fill(`Editable ${Date.now()}`)
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeEnabled()
})

test('"Check again" connects the page and keeps unsaved input', async ({ page }) => {
  const heading = `Kept ${Date.now()}`
  await page.clock.install()
  const preview = sitePath('/about-us')
  await page.route(preview, (route) => route.abort())
  await openEditor(page, 'about-us')
  const warning = page.getByText(/^The site did not load/)
  await skipWaits(page, warning)
  await headingField(page).fill(heading)

  await page.unroute(preview)
  await page.getByRole('button', { name: 'Check again' }).click()

  await expect(warning).toBeHidden()
  await expect(page.getByText('Checking the connection to the site…')).toBeHidden({
    timeout: 60_000,
  })
  await expect(headingField(page)).toBeVisible()
  await expect(headingField(page)).toHaveValue(heading)
  await expect(page.getByRole('button', { name: 'Check again' })).toBeHidden()
})

test('a site that cannot be reached leaves the page editable with a warning', async ({ page }) => {
  await page.clock.install()
  // Never answered, so the frame does not load.
  await page.route(sitePath('/about-us'), () => {})
  // The page's own load event waits for the frame, so it does not come either.
  await openEditor(page, 'about-us', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('iframe')).toBeAttached({ timeout: 60_000 })

  await skipWaits(page, page.getByText(/^The site did not load/))

  await headingField(page).fill(`Offline ${Date.now()}`)
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeEnabled()
})

test('a global is connected only when its preview page renders it', async ({ page }) => {
  await page.clock.install()
  // Until the flag is set, the editor hears from the page on the preview but not from the header.
  await page.addInitScript(() => {
    window.addEventListener(
      'message',
      (event) => {
        const { data } = event
        const fromGlobal = data?.type === 'git-pages:connected' && data.target.kind === 'global'
        if (fromGlobal && !('siteRendersGlobal' in window)) {
          event.stopImmediatePropagation()
        }
      },
      true,
    )
  })
  await openEditor(page, 'header')
  const menu = page.locator('[data-section-panel="menu"]')
  await expect(page.frameLocator('iframe').locator('nav').first()).toBeVisible({ timeout: 60_000 })

  await skipWaits(page, page.getByText(/^Not connected to the site\..*GitGlobal/))
  await expect(menu).toHaveCount(0)

  await page.evaluate(() => Object.assign(window, { siteRendersGlobal: true }))
  await page.getByRole('button', { name: 'Check again' }).click()
  await expect(menu).toBeVisible({ timeout: 60_000 })
})

/** Removes a draft an earlier test may have left, so the editor starts from the live page. */
const discardLeftoverDraft = async (page: Page, slug: string): Promise<void> => {
  const { draftSha } = await (await page.request.get(`/api/git-pages/pages/${slug}`)).json()
  if (draftSha) {
    await removeDraft(page, slug)
  }
}

/** Picks a form in the About page's contact section, or none, and publishes the page. */
const publishContactForm = async (page: Page, title: null | string): Promise<void> => {
  await page.goto('/admin/site-pages/about-us')
  const section = page.locator('[data-section-panel="contact"]')
  await section.locator('.collapsible__toggle').first().click()
  const field = section.locator('.field-type.relationship')
  if (title) {
    await field.locator('.rs__control').click()
    await page.getByRole('option', { name: title }).click()
  } else {
    await field.locator('.clear-indicator').click()
  }
  const send = page.frameLocator('iframe').getByRole('button', { name: 'Send' })
  await expect(send).toHaveCount(title ? 1 : 0, { timeout: 60_000 })
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect(page.getByText(/^Published\b.*\.$/).first()).toBeVisible({ timeout: 60_000 })
}

test('picking a form shows it in the preview and on the published page', async ({ page }) => {
  await openEditor(page, 'about-us')
  await discardLeftoverDraft(page, 'about-us')
  const send = page.getByRole('button', { name: 'Send' })

  // The seeded page has the form already, so it is taken off first.
  await publishContactForm(page, null)
  let restored = false
  try {
    await page.goto('/about-us')
    await expect(page.getByRole('heading', { name: 'Contact us' })).toBeVisible()
    await expect(send).toHaveCount(0)

    await publishContactForm(page, 'Contact form')
    restored = true
    await page.goto('/about-us')
    await expect(send).toBeVisible({ timeout: 60_000 })
  } finally {
    if (!restored) {
      await publishContactForm(page, 'Contact form')
    }
  }
})

test('a document visitors cannot see is named in a warning', async ({ page }) => {
  // The dev site has no private collection, so the answer says visitors cannot see the form.
  await page.route('**/api/git-pages/documents', async (route) => {
    const response = await route.fetch()
    const answer = await response.json()
    await route.fulfill({
      json: { ...answer, notPublic: { forms: Object.keys(answer.documents.forms ?? {}) } },
      response,
    })
  })

  await openEditor(page, 'about-us')

  await expect(
    page.getByText(/^Visitors cannot see these documents.*: Contact form\./),
  ).toBeVisible({ timeout: 60_000 })
})

test('the SEO tab shows only when the site uses SEO', async ({ page }) => {
  await openEditor(page, 'home')
  const seoTab = page.getByRole('tab', { name: 'SEO' })
  await expect(seoTab).toBeVisible({ timeout: 60_000 })

  // From here on the site's report reaches the editor as if it did not use SEO.
  await page.addInitScript(() => {
    window.addEventListener(
      'message',
      (event) => {
        const { data, origin, source } = event
        if (data?.type === 'git-pages:connected' && data.seo === true) {
          event.stopImmediatePropagation()
          window.dispatchEvent(
            new MessageEvent('message', { data: { ...data, seo: false }, origin, source }),
          )
        }
      },
      true,
    )
  })
  await page.reload()

  await expect(headingField(page)).toBeVisible({ timeout: 60_000 })
  await expect(seoTab).toHaveCount(0)
  await expect(page.getByRole('tablist')).toHaveCount(0)
})

test('the publish dialog offers a time only after Later is chosen', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  await page.getByRole('button', { name: 'Publish…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Publish this change' })
  const time = dialog.getByLabel('Publish at')

  await expect(dialog.getByRole('radio', { name: 'Now' })).toBeChecked()
  await expect(time).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Publish now' })).toBeVisible()

  await dialog.getByRole('radio', { name: 'Later' }).check()
  await expect(time).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Schedule', exact: true })).toBeVisible()
  await expect(dialog.getByRole('button', { name: 'Publish now' })).toHaveCount(0)

  await dialog.getByRole('radio', { name: 'Now' }).check()
  await expect(time).toHaveCount(0)
})

test('the publish dialog has no note field on local files', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  await page.getByRole('button', { name: 'Publish…' }).click()
  const dialog = page.getByRole('dialog', { name: 'Publish this change' })

  await expect(dialog.getByRole('button', { name: 'Publish now' })).toBeVisible()
  await expect(dialog.getByLabel('What did you change?')).toHaveCount(0)
  await expect(dialog.getByRole('textbox')).toHaveCount(0)
})

test('publishing from the Versions tab shows the notice at once and no version stays "Current"', async ({
  page,
}) => {
  // The header's file: no other test publishes it, so it starts as committed.
  const url = '/api/git-pages/globals/header'
  const label = page.locator('input[name="sections.menu.items.0.link.label"]')
  const versionsTab = page.getByRole('button', { name: /^Versions/ })
  const notice = page.getByText(
    /^The latest changes are not committed.*Commit content\/globals\/header\.json to add them\./,
  )
  const current = page.locator('.pb-versions').getByText('Current', { exact: true })

  const fillLabel = async (value: string): Promise<void> => {
    const section = page.locator('[data-section-panel="menu"]')
    await section.locator('.collapsible__toggle').first().click()
    await section.locator('.array-field__row .collapsible__toggle').first().click()
    await label.fill(value)
  }

  await openEditor(page, 'header')
  await fillLabel(`Start ${Date.now()}`)
  await versionsTab.click()
  await expect(current).toHaveCount(1)
  await expect(notice).toHaveCount(0)

  try {
    await publishNow(page)

    await expect(notice).toBeVisible({ timeout: 60_000 })
    await expect(page.locator('.pb-versions__open')).not.toHaveCount(0)
    await expect(current).toHaveCount(0)
  } finally {
    // Publishing the seeded label again leaves the file as it is committed, as a retry expects.
    const { uncommitted } = await (await page.request.get(`${url}/versions`)).json()
    if (uncommitted) {
      await page.goto('/admin/site-pages/header')
      await fillLabel('Home')
      await publishNow(page)
    }
  }
  expect(await (await page.request.get(`${url}/versions`)).json()).toMatchObject({
    uncommitted: false,
  })
})

/** The About page's sections as its code lists them. */
const aboutOrder = ['intro', 'note', 'contact']

/** The page's own sections as the site renders them; the header's menu is a global's. */
const expectSiteOrder = async (site: FrameLocator | Page, order: string[]): Promise<void> => {
  const rendered = site.locator('[data-section]:not([data-global])')
  await expect
    .poll(() => rendered.evaluateAll((all) => all.map((one) => one.getAttribute('data-section'))), {
      timeout: 60_000,
    })
    .toEqual(order)
}

const editorOrder = (page: Page): Promise<(null | string)[]> =>
  page
    .locator('[data-section-panel]')
    .evaluateAll((all) => all.map((one) => one.getAttribute('data-section-panel')))

/** The order in the editor and in its preview. */
const expectOrder = async (page: Page, order: string[]): Promise<void> => {
  await expect.poll(() => editorOrder(page)).toEqual(order)
  await expectSiteOrder(page.frameLocator('iframe'), order)
}

// An open section holds more handles and menus; the first are its own, in its header.
const dragHandle = (page: Page, id: string) =>
  page.locator(`[data-section-panel="${id}"] .collapsible__drag`).first()

const chooseMove = async (page: Page, id: string, item: 'Move Down' | 'Move Up'): Promise<void> => {
  await page.locator(`[data-section-panel="${id}"] .array-actions__button`).first().click()
  // Closed menus stay in the page.
  await page.getByRole('button', { name: item }).filter({ visible: true }).click()
}

const publishNow = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('button', { name: 'Publish now' }).click()
  await expect(page.getByText(/^Published\b.*\.$/).first()).toBeVisible({ timeout: 60_000 })
}

/** Publishes the About page in its code's order again, as other tests expect it. */
const restoreAboutOrder = async (page: Page): Promise<void> => {
  await page.goto('/admin/site-pages/about-us')
  await discardLeftoverDraft(page, 'about-us')
  await page.reload()
  await expect(dragHandle(page, 'intro')).toBeVisible({ timeout: 60_000 })
  let moved = false
  for (const [index, id] of aboutOrder.entries()) {
    for (let at = (await editorOrder(page)).indexOf(id); at > index; at -= 1) {
      await dragHandle(page, id).press('ArrowUp')
      await expect.poll(async () => (await editorOrder(page)).indexOf(id)).toBe(at - 1)
      moved = true
    }
  }
  if (moved) {
    await publishNow(page)
  }
}

test('a moved section shows in the preview and, once published, on the site in every language', async ({
  page,
}) => {
  // Tall enough to drag the open section without scrolling.
  await page.setViewportSize({ height: 2400, width: 1600 })
  await openEditor(page, 'about-us')
  await discardLeftoverDraft(page, 'about-us')
  await page.reload()
  try {
    await expectOrder(page, aboutOrder)
    const intro = page.locator('[data-section-panel="intro"]')
    await expect(intro.locator('input[name="sections.intro.heading"]')).toBeVisible()

    // Onto the open section, where a drop area that is not a section is the nearest one.
    const contactHandle = await dragHandle(page, 'contact').boundingBox()
    if (!contactHandle) {
      throw new Error('The drag handle is not on the page.')
    }
    const contactX = contactHandle.x + contactHandle.width / 2
    await page.mouse.move(contactX, contactHandle.y + contactHandle.height / 2)
    await page.mouse.down()
    await page.mouse.move(contactX, contactHandle.y - 10, { steps: 3 })
    const shrunk = await intro.boundingBox()
    if (!shrunk) {
      throw new Error('The open section is not on the page.')
    }
    await page.mouse.move(contactX, shrunk.y + shrunk.height * 0.7, { steps: 20 })
    await page.mouse.up()
    await expectOrder(page, ['contact', 'intro', 'note'])
    await dragHandle(page, 'contact').press('ArrowDown')
    await expectOrder(page, ['intro', 'contact', 'note'])
    await dragHandle(page, 'contact').press('ArrowDown')
    await expectOrder(page, aboutOrder)

    const handle = await dragHandle(page, 'intro').boundingBox()
    if (!handle) {
      throw new Error('The drag handle is not on the page.')
    }
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    // The open section shrinks once it is dragged, so the way to go is not known before.
    // Down until the note makes way, and no further: the contact section has not moved yet.
    const note = page.locator('[data-section-panel="note"]')
    let distance = 0
    while (distance < 2000 && !(await note.getAttribute('style'))?.includes('translate3d(0px, -')) {
      distance += 10
      await page.mouse.move(x, y + distance)
    }
    await page.mouse.up()
    await expectOrder(page, ['note', 'intro', 'contact'])

    await chooseMove(page, 'contact', 'Move Up')
    await expectOrder(page, ['note', 'contact', 'intro'])
    await chooseMove(page, 'note', 'Move Down')
    await expectOrder(page, ['contact', 'note', 'intro'])

    await dragHandle(page, 'contact').press('ArrowDown')
    await expectOrder(page, ['note', 'contact', 'intro'])
    await dragHandle(page, 'intro').press('ArrowUp')
    await expectOrder(page, ['note', 'intro', 'contact'])

    await publishNow(page)
    for (const url of ['/about-us', '/about-us?locale=es']) {
      await page.goto(url)
      await expectSiteOrder(page, ['note', 'intro', 'contact'])
    }
  } finally {
    await restoreAboutOrder(page)
  }
})

test('moving a section keeps unsaved text in the others', async ({ page }) => {
  const intro = `Intro ${Date.now()}`
  const contact = `Contact ${Date.now()}`
  await openEditor(page, 'about-us')
  await discardLeftoverDraft(page, 'about-us')
  await page.reload()
  await expectOrder(page, aboutOrder)
  const introHeading = page.locator('input[name="sections.intro.heading"]')
  const contactHeading = page.locator('input[name="sections.contact.heading"]')
  await introHeading.fill(intro)
  await page.locator('[data-section-panel="contact"] .collapsible__toggle').first().click()
  await contactHeading.fill(contact)

  await dragHandle(page, 'note').press('ArrowUp')
  await expectOrder(page, ['note', 'intro', 'contact'])
  await chooseMove(page, 'contact', 'Move Up')
  await expectOrder(page, ['note', 'contact', 'intro'])

  await expect(introHeading).toHaveValue(intro)
  await expect(contactHeading).toHaveValue(contact)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByRole('button', { name: 'Discard draft' })).toBeEnabled({ timeout: 60_000 })
  const saved = await (await page.request.get('/api/git-pages/pages/about-us')).json()
  expect(saved.content).toMatchObject({
    order: ['note', 'contact', 'intro'],
    sections: { contact: { heading: { en: contact } }, intro: { heading: { en: intro } } },
  })

  await removeDraft(page, 'about-us')
})

test('sections cannot be moved when the site does not follow the order', async ({ page }) => {
  await openEditor(page, 'about-us')
  const note = page.locator('[data-section-panel="note"]')
  // The name of a section's drag handle and of its move menu.
  const movers = page.getByRole('button', { name: /^Move \d · / })
  // A handle and a menu per section.
  await expect(movers).toHaveCount(6, { timeout: 60_000 })

  // From here on the site's report reaches the editor as if it did not follow the order.
  await page.addInitScript(() => {
    window.addEventListener(
      'message',
      (event) => {
        const { data, origin, source } = event
        if (data?.type === 'git-pages:connected' && data.reorder === true) {
          event.stopImmediatePropagation()
          window.dispatchEvent(
            new MessageEvent('message', { data: { ...data, reorder: false }, origin, source }),
          )
        }
      },
      true,
    )
  })
  await page.reload()

  await expect(note).toBeVisible({ timeout: 60_000 })
  // Offered again only once the site has answered, so wait for its preview.
  await expectSiteOrder(page.frameLocator('iframe'), aboutOrder)
  await expect(page.getByText('Checking the connection to the site…')).toBeHidden()
  await expect(movers).toHaveCount(0)
})

const MEDIA_UPLOADS = '**/api/git-pages/media'

const uploadedImage = { height: 600, src: '/content-media/dev-hero.png', width: 1200 }

const resume = (route: Route): Promise<void> => route.continue()

/** Holds the requests to `url` until the returned function answers them. */
const holdRequests = async (
  page: Page,
  url: RegExp | string,
  answer: (route: Route) => Promise<void>,
  isHeld: (route: Route) => boolean = () => true,
): Promise<{ count: () => number; release: () => Promise<void> }> => {
  const held: Route[] = []
  await page.route(url, async (route) => {
    if (isHeld(route)) {
      held.push(route)
    } else {
      await route.fallback()
    }
  })
  return {
    count: () => held.length,
    release: async () => {
      // A request is dropped when its route is taken away, so answer first.
      await Promise.all(held.map(answer))
      await page.unroute(url)
    },
  }
}

const anImage = { name: 'photo.png', buffer: Buffer.from('image'), mimeType: 'image/png' }

const answerUpload = (route: Route): Promise<void> => route.fulfill({ json: uploadedImage })

/**
 * Opens the editor from the list, with `from` changed to `to` in what the server sends it, such as
 * a value no save would accept. Only a page loaded by the client can be changed: Next's dev
 * client does not start in a document that Playwright answered.
 */
const openChangedEditor = async (page: Page, from: string, to: string): Promise<void> => {
  await openEditor(page, '')
  await page.route(
    (url) => url.pathname === '/admin/site-pages/home',
    async (route) => {
      const response = await route.fetch()
      await route.fulfill({ body: (await response.text()).replaceAll(from, to), response })
    },
  )
  await page.getByRole('link', { name: 'Home', exact: true }).click()
}

test('Back from a restored version puts the saved content back in the form', async ({ page }) => {
  const draft = `Draft ${Date.now()}`
  await openEditor(page, 'home')
  await headingField(page).fill(draft)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByRole('button', { name: 'Discard draft' })).toBeEnabled({ timeout: 60_000 })
  try {
    await page.getByRole('button', { name: /^Versions/ }).click()
    await page.locator('.pb-versions__open').first().click()
    await page.getByRole('button', { name: 'Restore this version' }).click()
    const banner = page.locator('.pb-banner').getByRole('button', { name: 'Cancel' })
    await expect(banner).toBeVisible({ timeout: 60_000 })
    await expect(headingField(page)).toHaveValue('Welcome')

    await page.evaluate(() => window.history.back())
    await page.getByRole('button', { name: 'Leave anyway' }).click()

    await expect(banner).toBeHidden({ timeout: 60_000 })
    await expect(headingField(page)).toHaveValue(draft)
    await expect(headingField(page)).toBeEnabled({ timeout: 60_000 })
  } finally {
    await removeDraft(page, 'home')
  }
})

test('an uploaded image lands in its own row when the rows were moved meanwhile', async ({
  page,
}) => {
  await openEditor(page, 'home')
  const section = page.locator('[data-section-panel="services"]')
  await section.locator('.collapsible__toggle').first().click()
  const rows = section.locator('.array-field__row')
  const upload = await holdRequests(page, MEDIA_UPLOADS, answerUpload)
  await rows.first().locator('input[type="file"]').setInputFiles(anImage)
  await expect.poll(upload.count).toBe(1)

  await rows.first().locator('.array-actions__button').first().click()
  await page.getByRole('button', { name: 'Move Down' }).filter({ visible: true }).click()
  await expect(section.locator('input[name="sections.services.items.1.title"]')).toHaveValue(
    'Design',
  )
  await upload.release()

  // Attached, not visible: a row may be collapsed.
  await expect(rows.nth(1).locator('.pb-image__focal')).toHaveCount(1)
  await expect(rows.first().locator('.pb-image__focal')).toHaveCount(0)
})

test('an image that arrives while a save runs is still an unsaved change', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Draft ${Date.now()}`)
  const upload = await holdRequests(page, MEDIA_UPLOADS, answerUpload)
  const save = await holdRequests(page, '**/api/git-pages/pages/about-us/draft', (route) =>
    route.continue(),
  )
  const intro = page.locator('[data-section-panel="intro"]')
  await intro.locator('input[type="file"]').first().setInputFiles(anImage)
  await expect.poll(upload.count).toBe(1)
  const saveDraft = page.getByRole('button', { name: 'Save draft' })
  await saveDraft.click()
  await expect.poll(save.count).toBe(1)

  await upload.release()
  await expect(intro.locator('.pb-image__focal')).toBeVisible()
  await save.release()
  await expect(page.getByRole('button', { name: 'Discard draft' })).toBeEnabled({ timeout: 60_000 })

  await expect(saveDraft).toBeEnabled()
  await removeDraft(page, 'about-us')
})

test('an image value without a file is reported and can be removed', async ({ page }) => {
  await openChangedEditor(page, '"src":"/content-media', '"old":"/content-media')
  const field = page.locator('.field-type.image').first()

  await expect(field.getByText('Choose an uploaded image.')).toBeVisible({ timeout: 60_000 })
  await field.getByRole('button', { name: 'Remove' }).click()
  await expect(field.getByText('Choose an uploaded image.')).toBeHidden()
})

test('a save that ends after the editor was left does not bring it back', async ({ page }) => {
  await openEditor(page, 'home')
  const answer = await page.request.get('/api/git-pages/globals/header/versions')
  const { versions } = await answer.json()
  await page.goto(`/admin/site-pages/home?version=${versions[0].id}`)
  await headingField(page).fill(`Draft ${Date.now()}`)
  const save = await holdRequests(page, '**/api/git-pages/pages/home/draft', (route) =>
    route.continue(),
  )
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect.poll(save.count).toBe(1)
  await page.locator('.step-nav a[href$="/site-pages"]').click()
  await page.getByRole('button', { name: 'Leave anyway' }).click()
  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/, { timeout: 60_000 })

  await save.release()

  await expect(page.getByText('Draft saved.')).toBeVisible({ timeout: 60_000 })
  // Longer than a navigation the save would start needs to change the address.
  await page.waitForTimeout(3000)
  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/)
  await removeDraft(page, 'home')
})

test('fields are locked while another language loads', async ({ page }) => {
  await openEditor(page, 'home')
  await expect(headingField(page)).toBeEnabled({ timeout: 60_000 })
  const spanish = await holdRequests(
    page,
    '**/admin/site-pages/home**',
    (route) => route.continue(),
    (route) => route.request().url().includes('locale=es'),
  )
  await page.locator('.pb-switch--menu').click()
  await page
    .locator('.popup-button-list__button', { has: page.locator('[data-locale="es"]') })
    .filter({ visible: true })
    .click()
  await expect.poll(spanish.count).toBeGreaterThan(0)

  await expect(headingField(page)).toBeDisabled()
  await spanish.release()
  await expect(page).toHaveURL(/locale=es/, { timeout: 60_000 })
  await expect(headingField(page)).toBeEnabled({ timeout: 60_000 })
})

test('a time with a mistyped year is refused in the dialog', async ({ page }) => {
  await openEditor(page, 'about-us')
  await headingField(page).fill(`Scheduled ${Date.now()}`)
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('radio', { name: 'Later' }).check()
  await page.getByLabel('Publish at').fill('20266-01-01T09:00')
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Publish this change' })
  await expect(dialog.getByRole('alert')).toHaveText('Pick a time before the year 10000.')
  await expect(dialog.getByLabel('Publish at')).toHaveValue('20266-01-01T09:00')
})

test('a click on a link inside a text being edited does not ask to leave', async ({ page }) => {
  await openEditor(page, 'home')
  await headingField(page).fill(`Unsaved ${Date.now()}`)
  const text = page.locator('[contenteditable="true"]').first()
  await expect(text).toBeVisible()

  const stopped = await text.evaluate((element) => {
    const link = document.createElement('a')
    link.href = '/admin'
    element.append(link)
    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    // Judged before the text editor's own handler, which stops the browser from following it.
    let asked = true
    link.addEventListener('click', () => {
      asked = false
    })
    link.dispatchEvent(click)
    link.remove()
    return asked
  })

  expect(stopped).toBe(false)
  await expect(page.getByText('Leave without saving?')).toBeHidden()
})

test('the editor calls an unreadable page unreadable, as the list does', async ({ page }) => {
  await openChangedEditor(page, '"status":"', '"status":"unreadable","was":"')

  await expect(page.locator('.pb-doc-controls__meta li').first()).toHaveText('Unreadable', {
    timeout: 60_000,
  })
})

test('a page is never shown with the content of another one', async ({ page }) => {
  await openEditor(page, 'home')
  await page.route(sitePath('/about-us'), (route) =>
    route.fulfill({ headers: { location: '/' }, status: 302 }),
  )
  await page.addInitScript(() => {
    window.addEventListener('message', ({ data }) => {
      if (data?.type === 'git-pages:content') {
        document.documentElement.dataset.contentFor = data.target.slug
      }
    })
  })
  await page.goto('/admin/site-pages/about-us')
  const site = page.frameLocator('iframe')
  await expect(site.locator('html')).toHaveAttribute('data-content-for', 'about-us', {
    timeout: 60_000,
  })

  // Longer than the page needs to render what it was sent.
  await page.waitForTimeout(500)
  await expect(site.locator('[data-section="services"]')).toBeVisible()
})

test('a save that ends while the next page still loads does not call the viewer back', async ({
  page,
}) => {
  await openEditor(page, 'home')
  const answer = await page.request.get('/api/git-pages/globals/header/versions')
  const { versions } = await answer.json()
  await page.goto(`/admin/site-pages/home?version=${versions[0].id}`)
  await headingField(page).fill(`Draft ${Date.now()}`)
  const save = await holdRequests(page, '**/api/git-pages/pages/home/draft', resume)
  const list = await holdRequests(page, /\/admin\/site-pages(?:\?|$)/, resume)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect.poll(save.count).toBe(1)
  await page.locator('.step-nav a[href$="/site-pages"]').click()
  await page.getByRole('button', { name: 'Leave anyway' }).click()
  await expect.poll(list.count).toBeGreaterThan(0)

  await save.release()
  await expect(page.getByText('Draft saved.')).toBeVisible({ timeout: 60_000 })
  await list.release()

  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/, { timeout: 60_000 })
  // Longer than a navigation the save would start needs to change the address.
  await page.waitForTimeout(3000)
  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/)
  await removeDraft(page, 'home')
})

test('fields that differ from the published page are highlighted', async ({ page }) => {
  await openEditor(page, 'home')
  const heading = `Highlight ${Date.now()}`
  await headingField(page).fill(heading)
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('button', { name: 'Publish now' }).click()
  const wrapper = page.locator('.git-pages-editor .field-type.text', {
    has: page.locator('#field-sections__hero__heading'),
  })
  const key = page.getByText('Highlights show what differs from the published page.')
  await expect(key).toBeHidden()
  await expect(wrapper).toHaveCSS('box-shadow', 'none')

  await headingField(page).fill(`${heading} edited`)
  await expect(key).toBeVisible()
  await expect(wrapper).not.toHaveCSS('box-shadow', 'none')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.reload()
  await expect(wrapper).not.toHaveCSS('box-shadow', 'none')

  await removeDraft(page, 'home')
})

/** Schedules the About page far ahead with `heading`, through the publish dialog. */
const scheduleAbout = async (page: Page, heading: string): Promise<void> => {
  await discardLeftoverDraft(page, 'about-us')
  await page.reload()
  await headingField(page).fill(heading)
  await page.getByRole('button', { name: 'Publish…' }).click()
  await page.getByRole('radio', { name: 'Later' }).check()
  await page.getByLabel('Publish at').fill('2990-01-01T09:00')
  await page.getByRole('button', { name: 'Schedule', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Unschedule', exact: true })).toBeEnabled({ timeout: 60_000 })
}

/** That the editor offers no way to change a section's fields, its rows or the section order. */
const expectLocked = async (page: Page, sectionId: string): Promise<void> => {
  const section = page.locator(`[data-section-panel="${sectionId}"]`)
  await expect(section.locator(`input[name="sections.${sectionId}.heading"]`)).not.toBeEditable()
  await expect(section.locator('[contenteditable]').first()).toHaveAttribute(
    'contenteditable',
    'false',
  )
  await expect(section.getByRole('button', { name: 'Choose from media' })).toBeDisabled()
  await expect(section.getByRole('combobox', { name: 'URL' }).first()).not.toBeEditable()
  await expect(section.locator('input[name$="link.label"]').first()).not.toBeEditable()
  await expect(section.getByRole('button', { name: 'Add Link' })).toHaveCount(0)
  await expect(section.locator('.array-actions__button')).toHaveCount(0)
  // A section's drag handle and move menu.
  await expect(page.getByRole('button', { name: /^Move \d · / })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeDisabled()
}

test('without edit access the editor is read-only and says why', async ({ page }) => {
  await openEditor(page, 'home', { user: viewerUser })
  await expect(
    page.getByText('Read-only: you are not allowed to edit this page.'),
  ).toBeVisible()
  // The site has answered, so what is missing below is not still on its way.
  await expect(page.getByText('Checking the connection to the site…')).toBeHidden({
    timeout: 60_000,
  })
  await expectLocked(page, 'hero')
  const hero = page.locator('[data-section-panel="hero"]')
  await expect(hero.getByLabel('Alt text')).not.toBeEditable()
  await expect(hero.getByRole('button', { name: /^Set the focal point/ })).toBeDisabled()
  await expect(hero.getByRole('button', { name: 'Replace' })).toBeDisabled()
  await expect(hero.getByRole('button', { name: 'Remove' })).toBeDisabled()

  // Looking around still works: the preview, the tabs and the versions.
  await expect(page.frameLocator('iframe').locator('[data-section="hero"]')).toBeVisible()
  await page.getByRole('tab', { name: 'SEO' }).click()
  await expect(page.locator('input[name="seo.title"]')).toBeVisible()
  await expect(page.locator('input[name="seo.title"]')).not.toBeEditable()
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  // The version has loaded, so only the lock keeps Restore off.
  await expect(page.getByRole('tabpanel').locator('.pb-diff, .pb-diff__empty')).toBeVisible({
    timeout: 60_000,
  })
  await expect(page.getByRole('button', { name: 'Restore this version' })).toBeDisabled()
})

test('a scheduled draft is read-only without publish access', async ({ page }) => {
  await openEditor(page, 'about-us')
  await scheduleAbout(page, `Scheduled ${Date.now()}`)
  try {
    await page.context().clearCookies()
    await openEditor(page, 'about-us', { user: writerUser })
    const reason = page.getByText(
      'Read-only: this draft is scheduled, so changing it needs publish access.',
    )
    await expect(reason).toBeVisible()
    await expect(page.getByText('Checking the connection to the site…')).toBeHidden({
      timeout: 60_000,
    })
    await expectLocked(page, 'intro')
    await expect(page.getByRole('button', { name: 'Unschedule', exact: true })).toBeDisabled()
    await expect(page.getByRole('button', { name: 'Discard draft' })).toBeDisabled()

    // The schedule locks the page, not the user: a page without one stays editable.
    await page.goto('/admin/site-pages/home')
    await expect(headingField(page)).toBeEditable({ timeout: 60_000 })
    await expect(reason).toBeHidden()
  } finally {
    await page.context().clearCookies()
    await openEditor(page, 'about-us')
    await removeDraft(page, 'about-us')
  }
})

test('Unschedule takes the publish time away and keeps the draft', async ({ page }) => {
  const heading = `Unscheduled ${Date.now()}`
  await openEditor(page, 'about-us')
  await scheduleAbout(page, heading)
  try {
    const unschedule = page.getByRole('button', { name: 'Unschedule', exact: true })
    await unschedule.click()

    await expect(page.getByText('Unscheduled.')).toBeVisible({ timeout: 60_000 })
    await expect(unschedule).toHaveCount(0, { timeout: 60_000 })
    await expect(headingField(page)).toHaveValue(heading)
    const saved = await (await page.request.get('/api/git-pages/pages/about-us')).json()
    expect(saved.draft.publishAt).toBeNull()
    // In whichever language the admin is in: an earlier test may have switched it.
    expect(Object.values(saved.content.sections.intro.heading)).toContain(heading)
  } finally {
    await removeDraft(page, 'about-us')
  }
})

/** Opens the home page from the list, so Back leads to the list, and holds an image upload. */
const startHomeUpload = async (page: Page): Promise<() => Promise<void>> => {
  await openEditor(page, '')
  await page.getByRole('link', { name: 'Home', exact: true }).click()
  await page.waitForURL(/\/admin\/site-pages\/home$/)
  const upload = await holdRequests(page, MEDIA_UPLOADS, answerUpload)
  await page.locator('[data-section-panel="hero"] input[type="file"]').setInputFiles(anImage)
  await expect.poll(upload.count).toBe(1)
  return upload.release
}

test('leaving while an image uploads asks first', async ({ page }) => {
  const release = await startHomeUpload(page)

  await page.evaluate(() => window.history.back())

  await expect(page.getByText('Leave without saving?')).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Leave anyway' }).click()
  await expect(page).toHaveURL(/\/admin\/site-pages\/?$/)
  await release()
})

test('restoring a version while an image uploads asks first', async ({ page }) => {
  const release = await startHomeUpload(page)

  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  await page.getByRole('button', { name: 'Restore this version' }).click()

  await expect(page.getByText('Restore this version?')).toBeVisible({ timeout: 10_000 })
  await release()
})

test('an image that arrives after a discard is not put in the reloaded form', async ({ page }) => {
  await openEditor(page, 'about-us')
  const heading = headingField(page)
  await heading.fill(`Draft ${Date.now()}`)
  const saveDraft = page.getByRole('button', { name: 'Save draft' })
  await saveDraft.click()
  const discardButton = page.getByRole('button', { name: 'Discard draft' })
  await expect(discardButton).toBeEnabled({ timeout: 60_000 })
  const upload = await holdRequests(page, MEDIA_UPLOADS, (route) =>
    route.fulfill({ json: { ...uploadedImage, src: '/content-media/arrived-late.png' } }),
  )
  const intro = page.locator('[data-section-panel="intro"]')
  await intro.locator('input[type="file"]').first().setInputFiles(anImage)
  await expect.poll(upload.count).toBe(1)

  await discardButton.click()
  await expect.soft(page.getByText('your unsaved changes are lost too')).toBeVisible()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(page.getByText('Draft discarded.')).toBeVisible()
  await expect(heading).toBeEnabled({ timeout: 60_000 })
  await upload.release()
  await expect(intro.getByText('Uploading…')).toHaveCount(0)

  await expect(intro.locator('img[src*="arrived-late"]')).toHaveCount(0)
  await expect(saveDraft).toBeDisabled()
})

test('the arrow keys switch between the Changes and Preview tabs of a version', async ({
  page,
}) => {
  await openEditor(page, 'home')
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').first().click()
  const changesTab = page.getByRole('tab', { name: 'Changes' })
  const previewTab = page.getByRole('tab', { name: 'Preview' })
  await expect(previewTab).toHaveAttribute('tabindex', '-1')
  await changesTab.focus()

  await page.keyboard.press('ArrowRight')
  await expect(previewTab).toBeFocused()
  await expect(previewTab).toHaveAttribute('aria-selected', 'true')
  await expect(changesTab).toHaveAttribute('tabindex', '-1')
  await page.keyboard.press('ArrowRight')
  await expect(changesTab).toBeFocused()
  await page.keyboard.press('End')
  await expect(previewTab).toBeFocused()
  await page.keyboard.press('Home')
  await expect(changesTab).toHaveAttribute('aria-selected', 'true')
})

const servicesContent = (items: { id: string; title: { en: string } }[]) => ({
  sections: { services: { items } },
})

test('a list row moved since a version is shown as moved', async ({ page }) => {
  const id = 'a'.repeat(40)
  const design = { id: 'design', title: { en: 'Design' } }
  const code = { id: 'code', title: { en: 'Code' } }
  await page.route('**/api/git-pages/pages/home/versions', (route) =>
    route.fulfill({
      json: {
        current: servicesContent([design, code]),
        emptyReason: null,
        file: 'content/pages/home.json',
        uncommitted: false,
        versions: [{ id, author: 'Dev', date: '2026-01-01T00:00:00.000Z', message: 'Reordered' }],
      },
    }),
  )
  await page.route(`**/api/git-pages/pages/home/versions/${id}`, (route) =>
    route.fulfill({ json: { content: servicesContent([code, design]) } }),
  )
  await openEditor(page, 'home')
  await page.getByRole('button', { name: /^Versions/ }).click()
  await page.locator('.pb-versions__open').click()

  const diff = page.locator('.pb-diff')
  await expect(diff.getByRole('button', { name: /^Item \d \(moved from \d\)$/ })).toHaveCount(1)
  await expect(diff.getByRole('button', { name: /changed/ })).toHaveCount(0)
})

test('the suggestion the arrow keys are on is the selected one', async ({ page }) => {
  await openEditor(page, 'home')
  const url = page
    .locator('[data-section-panel="hero"]')
    .getByRole('combobox', { name: 'URL' })
    .first()
  await expect(page.locator('.pb-doc-controls__meta time').first()).not.toBeEmpty()
  await url.focus()
  const options = page.getByRole('listbox').getByRole('option')
  // The second suggestion becomes the value, so the value and the keys' option differ.
  await options.nth(1).click()
  // The other language's suggestions carry it in their URL.
  await expect(url).toHaveValue(/^\/about-us/)

  await page.keyboard.press('ArrowDown')

  await expect(options.first()).toHaveAttribute('aria-selected', 'true')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'false')
  await expect(options.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(page.getByRole('option', { selected: true })).toHaveCount(1)
})

test('a typed preview size keeps the focus', async ({ page }) => {
  await openEditor(page, 'home')
  const width = page.getByRole('spinbutton', { name: 'Width' })
  await expect(width).not.toHaveValue('')

  await width.fill('500')
  await width.press('Enter')

  await expect(page.locator('.pb-preview__area iframe')).toHaveCSS('width', '500px')
  await expect(width).toBeFocused()
  await expect(width).toHaveValue('500')
  // What is no size goes back to the frame's.
  await width.fill('0')
  await width.press('Enter')
  await expect(width).toHaveValue('500')
})

test('cancelling a restored version while an image uploads asks first', async ({ page }) => {
  await openEditor(page, 'home')
  const answer = await page.request.get('/api/git-pages/globals/header/versions')
  const { versions } = await answer.json()
  await page.goto(`/admin/site-pages/home?version=${versions[0].id}`)
  await expect(page.getByText('Showing an older version.')).toBeVisible()
  const upload = await holdRequests(page, MEDIA_UPLOADS, answerUpload)
  await page.locator('[data-section-panel="hero"] input[type="file"]').setInputFiles(anImage)
  await expect.poll(upload.count).toBe(1)

  await page.locator('.pb-banner').getByRole('button', { name: 'Cancel' }).click()

  await expect(page.getByText('Stop restoring this version?')).toBeVisible({ timeout: 10_000 })
  await upload.release()
})
