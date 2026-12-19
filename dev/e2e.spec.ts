import { expect, type Page, type Route, test } from '@playwright/test'

import { devUser } from './helpers/credentials.js'

// The dev server compiles each route on its first visit.
test.setTimeout(180_000)
test.use({ actionTimeout: 60_000, navigationTimeout: 90_000 })

const openEditor = async (page: Page, slug: string): Promise<void> => {
  await page.goto('/admin/login')
  await page.fill('#field-email', devUser.email)
  await page.fill('#field-password', devUser.password)
  await page.click('.form-submit button')
  await page.waitForURL(/\/admin\/?$/)
  await page.goto(`/admin/site-pages/${slug}`)
}

const headingField = (page: Page) => page.locator('input[name$="heading"]').first()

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
