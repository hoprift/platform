import assert from 'node:assert/strict'
import test from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { monitor } from '../server/telemetry.ts'
import { withPreview } from './preview.ts'

test('the five-second poll updates platform and per-game player counts together', async (t) => {
    const page = await withPreview(t)
    const data: Snapshot = await (await page.request.get(new URL('/api/ops', page.url()).href)).json()
    const start = Date.UTC(2026, 11, 19, 12)
    const metrics = monitor(data.games, start)
    let snapshot = metrics(start)
    await page.clock.install({ time: start })
    await page.clock.pauseAt(start + 1000)
    await page.route('**/api/ops', async (route) => {
        const { servers, history } = snapshot
        const now = history.at(-1)!.at
        await route.fulfill({ json: { ...data, now, servers, history } })
    })

    const main = page.getByRole('main')
    const online = main.locator('section').filter({ has: page.getByRole('heading', { name: 'Players online' }) })
    async function checkCounts() {
        let total = 0
        for (const game of data.games.filter((game) => game.status === 'published')) {
            const hosts = snapshot.servers.filter((server) => server.gameId === game.id)
            const players = hosts.reduce((sum, server) => sum + server.players, 0)
            total += players
            const row = main.getByRole('row').filter({ hasText: game.name })
            await row.getByRole('cell', { name: players.toLocaleString('en-US'), exact: true }).waitFor()
        }
        assert.equal(await online.locator('strong').innerText(), total.toLocaleString('en-US'))
        return total
    }

    await page.reload()
    const initial = await checkCounts()
    snapshot = metrics(start + 5000)
    await page.clock.fastForward(5000)
    assert.notEqual(await checkCounts(), initial)
})
