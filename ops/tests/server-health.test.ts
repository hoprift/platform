import assert from 'node:assert/strict'
import test from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('current availability includes degraded servers and distinguishes an outage from missing data', async (t) => {
    const page = await withPreview(t)
    const overview = page.url()
    const data: Snapshot = await (await page.request.get(new URL('/api/ops', overview).href)).json()
    const [healthy, degraded, offline] = data.servers
    data.servers = [
        { ...healthy, status: 'healthy', uptimeSeconds: 42 },
        { ...degraded, status: 'degraded', uptimeSeconds: 90060 },
        { ...offline, status: 'offline', uptimeSeconds: 123 },
    ]
    await page.route('**/api/ops', (route) => route.fulfill({ json: data }))
    await page.reload()
    const panel = page.locator('.health')
    await panel.getByText('2 of 3 reachable').waitFor()
    assert.equal(await panel.locator('strong').innerText(), '66.7%')
    const deployed = page.getByRole('row').filter({ hasText: data.games[0].name })
    assert.equal(
        await deployed.getByRole('cell').nth(3).innerText(),
        (healthy.players + degraded.players).toLocaleString('en-US'),
    )
    await panel.getByRole('link', { name: 'View servers' }).click()
    for (const [server, duration] of [
        [healthy, '42s'],
        [degraded, '1d 1h 1m'],
        [offline, '—'],
    ] as const) {
        const row = page.getByRole('row').filter({ hasText: server.id })
        assert.equal(await row.getByRole('cell').nth(2).innerText(), duration)
    }

    data.servers = [data.servers[2]]
    await page.goto(overview)
    await page.reload()
    await panel.getByText('0 of 1 reachable').waitFor()
    assert.equal(await panel.locator('strong').innerText(), '0%')
    data.servers = []
    await page.reload()
    await panel.getByText('No server telemetry available.').waitFor()
    assert.equal(await panel.locator('.ring').count(), 0)
})
