import assert from 'node:assert/strict'
import test from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('paused logs survive ordinary polls but never cross actor, environment or role changes', async (t) => {
    const page = await withPreview(t)
    const admin: Snapshot = await (await page.request.get(new URL('/api/ops', page.url()).href)).json()
    let snapshot = admin
    await page.route('**/api/ops', (route) => route.fulfill({ json: snapshot }))
    await page.clock.install()
    await page.reload()
    await page.locator('nav a[href="#logs"]').click()
    const pause = page.getByRole('button', { name: 'Pause' })
    const logs = page.locator('table.logs')
    const privateLinks = logs.locator('a[href^="#players/"], a[href^="#history/"], a[href^="#traces/"]')
    await pause.click()

    // The alert count updates outside the paused panel when this poll arrives.
    snapshot = { ...admin, servers: [], logs: [] }
    await page.clock.fastForward(5000)
    await page.getByRole('button', { name: 'Server alerts (0)' }).waitFor()
    assert((await privateLinks.count()) > 0)
    assert((await logs.locator('details').count()) > 0)

    snapshot = { ...admin, actor: 'Second operator' }
    await page.clock.fastForward(5000)
    await pause.click()
    snapshot = { ...snapshot, environment: 'staging' }
    await page.clock.fastForward(5000)
    await pause.click()
    const search = page.getByLabel('Search logs')
    await search.fill('NovaRay')
    assert((await privateLinks.count()) > 0)
    snapshot = {
        ...snapshot,
        role: 'viewer',
        players: [],
        generations: [],
        reports: [],
        audit: [],
        logs: admin.logs.map((log) => ({ ...log, playerId: undefined, sessionId: undefined, details: undefined })),
    }
    await page.clock.fastForward(5000)
    await page.locator('.identity').getByText('viewer').waitFor()
    await pause.waitFor()
    assert.equal(await logs.locator('tbody tr').count(), snapshot.logs.length)
    assert.equal(await privateLinks.count(), 0)
    assert.equal(await logs.locator('details').count(), 0)
    await search.fill('NovaRay')
    await page.getByText('No log entries match these filters.').waitFor()
})
