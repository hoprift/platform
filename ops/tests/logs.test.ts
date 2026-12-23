import assert from 'node:assert/strict'
import test from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('logs isolate paused snapshots across identity changes and correlate shared generation requests', async (t) => {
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
    const sessionLink = `a[href="#history/${entry.sessionId}?group=Session&player=${entry.playerId}&game=${entry.gameId}"]`
    const links = logs
        .locator('.log-links')
        .filter({ has: page.locator(sessionLink) })
        .first()
    assert.equal(
        await links.locator(`a[href="#players/${entry.playerId}"]`).innerText(),
        `${affectedPlayer.name} (${entry.playerId})`,
    )
    assert.equal(
        await links.locator(`a[href="#games/${entry.gameId}"]`).innerText(),
        `${affectedGame.name} (${entry.gameId})`,
    )
    assert.equal(await links.locator(sessionLink).innerText(), entry.sessionId)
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

    // Kern emits a single bare request log, even when multiple operations generated saves.
    const run = { ...admin.generations[0], requestTraceId: 'http-request', gameId: '世界 ?#', prompt: 'Private prompt' }
    snapshot = {
        ...admin,
        environment: 'staging',
        logs: [{ traceId: run.requestTraceId, at: run.at, service: 'Kern', level: 'info', message: 'POST save' }],
        generations: [run, { ...run, traceId: 'second-save' }],
    }
    await page.clock.fastForward(5000)
    await logs.getByText('POST save').waitFor()
    assert.equal(await logs.locator('tbody tr').count(), 1)
    assert.equal(await logs.getByText(run.prompt).count(), 0)
    assert.equal(
        await logs.locator('a[href^="#games/"]').getAttribute('href'),
        '#games/' + encodeURIComponent(run.gameId),
    )
    assert.equal(await logs.locator('a[href^="#players/"]').getAttribute('href'), '#players/' + run.playerId)
    assert.equal(
        await logs.locator('a[href^="#history/"]').getAttribute('href'),
        '#history/' +
            run.sessionId +
            '?' +
            new URLSearchParams({ group: 'Session', player: run.playerId, game: run.gameId }),
    )
    snapshot = { ...snapshot, generations: [run, { ...run, traceId: 'second-save', sessionId: 'another-session' }] }
    await page.clock.fastForward(5000)
    await logs.locator('a[href^="#history/"]').waitFor({ state: 'detached' })
    await controls.getByLabel('Players').selectOption(run.playerId)
    assert.equal(await logs.locator('a[href^="#traces/"]').count(), 2)
    await logs.locator('a[href="#traces/second-save"]').click()
    await page.locator('.trace-summary').getByText(run.prompt).waitFor()
    assert.equal(await page.getByRole('link', { name: 'View logs' }).getAttribute('href'), '#logs/http-request')

    // Session identifiers can be reused across both games and players.
    snapshot = {
        ...snapshot,
        generations: [
            run,
            { ...run, traceId: 'other-game', gameId: 'another-game' },
            { ...run, traceId: 'other-player', playerId: 'another-player' },
            { ...run, traceId: 'same-session' },
        ],
    }
    await page.clock.fastForward(5000)
    await page.locator('nav a[href="#tokens"]').click()
    await page.getByLabel('Group by').selectOption('Session')
    const rows = page.getByRole('table', { name: 'Cost breakdown' }).locator('tbody tr')
    assert.equal(await rows.count(), 3)
    const target = rows.filter({ has: page.locator('td:nth-child(2)', { hasText: /^2$/ }) })
    await target.getByRole('link').click()
    const history = page.locator('.creation-history tbody tr')
    await history.first().waitFor()
    assert.equal(await history.count(), 2)
    assert.equal(new URLSearchParams(page.url().split('?')[1]).get('hours'), '168')
    await history.locator('a.creation-prompt[href="#traces/same-session"]').click()
    await page.locator('.trace-summary a[href^="#history/"]').click()
    await history.first().waitFor()
    assert.equal(await history.count(), 2)
    await page.evaluate((id) => {
        location.hash = 'history/' + encodeURIComponent(id) + '?group=Session'
    }, run.sessionId)
    await history.nth(3).waitFor()
    assert.equal(await history.count(), 4)
})
