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
    const game = admin.games.find((g) => admin.logs.some((log) => log.gameId === g.id))
    assert(game)
    await search.fill('  ' + game.name.toUpperCase() + '  ')
    assert.equal(await logs.locator('tbody tr').count(), admin.logs.filter((log) => log.gameId === game.id).length)
    await search.clear()
    const entry = admin.logs.find((log) => log.playerId && log.sessionId)
    assert(entry?.playerId && entry.sessionId)
    const affectedPlayer = admin.players.find((p) => p.id === entry.playerId)
    const affectedGame = admin.games.find((g) => g.id === entry.gameId)
    assert(affectedPlayer && affectedGame)
    const links = logs
        .locator('.log-links')
        .filter({ has: page.locator(`a[href="#history/${entry.sessionId}?group=Session"]`) })
        .first()
    assert.equal(
        await links.locator(`a[href="#players/${entry.playerId}"]`).innerText(),
        `${affectedPlayer.name} (${entry.playerId})`,
    )
    assert.equal(
        await links.locator(`a[href="#games/${entry.gameId}"]`).innerText(),
        `${affectedGame.name} (${entry.gameId})`,
    )
    assert.equal(
        await links.locator(`a[href="#history/${entry.sessionId}?group=Session"]`).innerText(),
        entry.sessionId,
    )
    const controls = page.locator('.log-controls')
    await controls.getByLabel('Players').selectOption(entry.playerId)
    const byPlayer = admin.logs.filter((log) => log.playerId === entry.playerId)
    assert.equal(await logs.locator('tbody tr').count(), byPlayer.length)
    await controls.getByLabel('Sessions').selectOption(entry.sessionId)
    const bySession = byPlayer.filter((log) => log.sessionId === entry.sessionId)
    assert.equal(await logs.locator('tbody tr').count(), bySession.length)
    await controls.getByLabel('Log period').selectOption('custom')
    const minute = await page.evaluate(
        (at) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 16),
        entry.at,
    )
    await controls.getByLabel('From', { exact: true }).fill(minute)
    await controls.getByLabel('To', { exact: true }).fill(minute)
    assert.equal(
        await logs.locator('tbody tr').count(),
        bySession.filter((log) => Math.floor(log.at / 60_000) === Math.floor(entry.at / 60_000)).length,
    )
    await controls.getByLabel('Log period').selectOption('0')
    await controls.getByLabel('Players').selectOption('')
    await controls.getByLabel('Sessions').selectOption('')
    await search.fill('NovaRay')
    assert((await privateLinks.count()) > 0)
    snapshot = {
        ...snapshot,
        role: 'viewer',
        players: [],
        generations: [],
        reports: [],
        audit: [],
        logs: admin.logs.map((log) => ({
            ...log,
            playerId: undefined,
            sessionId: undefined,
            details: undefined,
            exception: undefined,
        })),
    }
    await page.clock.fastForward(5000)
    await page.locator('.identity').getByText('viewer').waitFor()
    await pause.waitFor()
    assert.equal(await logs.locator('tbody tr').count(), snapshot.logs.length)
    assert.equal(await privateLinks.count(), 0)
    assert.equal(await controls.getByLabel(/Players|Sessions/).count(), 0)
    assert.equal(await logs.locator('details').count(), 0)
    await search.fill('NovaRay')
    await page.getByText('No log entries match these filters.').waitFor()
})
