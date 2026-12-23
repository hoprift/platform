import assert from 'node:assert/strict'
import test from 'node:test'
import type { Page } from 'playwright-core'
import type { Action } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('two tabs cannot restore a sanction they have not reviewed', async (t) => {
    const first = await withPreview(t)
    const second = await first.context().newPage()
    const url = first.url()
    const start = Date.now()
    await first.clock.install({ time: start })
    await first.clock.pauseAt(start + 1000)

    async function prepare(page: Page, action: Action) {
        await page.getByRole('combobox', { name: 'Action' }).selectOption(action)
        await page.getByLabel('Reason').fill('Review evidence for ' + action)
        return page.getByRole('button', { name: 'Apply action' })
    }
    async function apply(page: Page, action: Action, status: string) {
        await (await prepare(page, action)).click()
        await page.getByText(status, { exact: true }).waitFor()
    }
    async function checkStale(status: string) {
        await first.getByText(status, { exact: true }).waitFor()
        await first.getByRole('alert').filter({ hasText: 'This record changed' }).waitFor()
        assert.equal(await first.getByRole('combobox', { name: 'Action' }).inputValue(), '')
        assert(await first.getByRole('button', { name: 'Apply action' }).isDisabled())
    }

    // Before the next poll, the API rejects the stale write and the form fetches the new decision.
    await first.goto(url + '#players/p-1001')
    await first.reload()
    await apply(first, 'suspend', 'Suspended')
    const restore = await prepare(first, 'restore')
    await second.goto(first.url())
    await apply(second, 'ban', 'Banned')
    const response = first.waitForResponse('**/api/ops/actions')
    await restore.click()
    assert.equal((await response).status(), 409)
    await checkStale('Banned')
    const history = first.locator('section').filter({ has: first.getByRole('heading', { name: 'Moderation history' }) })
    await history.getByRole('row').filter({ hasText: 'This record changed' }).getByText('Failure').waitFor()
    await history.getByRole('row').filter({ hasText: 'Review evidence for ban' }).getByText('Success').waitFor()

    // If the poll arrives first, Restore remains legal but must be deliberately selected again.
    await first.goto(url + '#games/orbit')
    await apply(first, 'disable', 'Disabled')
    await apply(first, 'remove', 'Removed')
    await prepare(first, 'restore')
    await second.goto(first.url())
    await second.reload()
    await apply(second, 'restore', 'Disabled')
    await first.clock.fastForward(5000)
    await checkStale('Disabled')
    await apply(first, 'restore', 'Published')
})
