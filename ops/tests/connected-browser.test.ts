import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import type { Role, Snapshot } from '../contracts.ts'
import { fixtures } from '../server/fixtures.ts'
import { consoleServer } from '../server/http.ts'
import { openStore } from '../server/store.ts'

test('connected navigation fetches scoped details and drops them when access changes', async (t) => {
    const db = openStore(':memory:', 'staging')
    t.after(() => db.close())
    const now = Date.now()
    const { players, reports, games, generations } = fixtures(now)
    db.ingest(
        {
            players: players.map((record) => {
                const { revision: _, restrictions: __, status: ___, ...player } = record
                return player
            }),
            reports: reports.map((record) => {
                const { status: _, ...report } = record
                return report
            }),
            games: games.map((record) => {
                const { revision: _, ...game } = record
                return game
            }),
            generations,
            logs: [
                {
                    at: generations[0].at + 100,
                    traceId: generations[0].traceId,
                    spanId: 'render-1',
                    parentSpanId: 'tool-1',
                    durationMs: 42,
                    message: 'function.render',
                    service: 'Forma',
                    level: 'info',
                },
            ],
        },
        now,
    )
    let role: Role = 'admin'
    const origin = 'https://ops.example.test'
    const server = consoleServer(
        resolve('dist'),
        db,
        origin,
        async () => ({ actor: 'staff-1', role }),
        randomUUID(),
        randomUUID(),
    )
    t.after(() => {
        server.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address !== 'string')
    const url = 'http://127.0.0.1:' + address.port
    const brave = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    const executablePath = process.env.BRAVE_PATH || (existsSync(brave) ? brave : undefined)
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const errors: Error[] = []
    page.on('pageerror', (error) => errors.push(error))
    // The test server's ephemeral loopback port isn't known when configuring the trusted origin.
    await page.route('**/api/ops/actions', async (route) => {
        const response = await route.fetch({ headers: { ...route.request().headers(), origin } })
        await route.fulfill({ response })
    })
    const main = page.getByRole('main')
    async function visit(scope: string, navigate: () => Promise<unknown>): Promise<Snapshot> {
        const response = page.waitForResponse(
            (res) => res.url() === url + '/api/ops' && res.request().headers()['x-ops-scope'] === scope,
        )
        const [snapshot] = await Promise.all([response, navigate()])
        assert.equal(snapshot.status(), 200)
        return snapshot.json()
    }
    const malformed = await visit('players/%', () => page.goto(url + '/#players/%'))
    assert(malformed.players.every((p) => !p.email && !p.transactions.length))
    assert(malformed.generations.every((run) => !run.prompt))
    const list = await visit('players', () => page.goto(url + '/#players'))
    assert(list.players.every((p) => !p.transactions.length && !p.matches.length && !p.friends.length))
    const player = await visit('players/p-1001', () => main.getByRole('link', { name: /NovaRay/ }).click())
    await main.getByText('Monthly allocation').waitFor()
    assert.deepEqual(
        player.players.filter((p) => p.transactions.length).map((p) => p.id),
        ['p-1001'],
    )
    assert(player.reports.every((r) => !r.evidence))
    const report = await visit('reports/rep-31', () => main.getByText('Abusive chat').click())
    await main.getByText(/Party chat flagged/).waitFor()
    assert.deepEqual(
        report.reports.filter((r) => r.evidence).map((r) => r.id),
        ['rep-31'],
    )
    assert(report.generations.every((run) => !run.prompt))
    await main.getByRole('combobox', { name: 'Action' }).selectOption('warn')
    await main.getByLabel('Reason').fill('Review chat policy')
    await main.getByRole('button', { name: 'Apply and resolve' }).click()
    await main.getByRole('cell', { name: 'Review chat policy' }).waitFor()
    assert(db.policy('p-1001', null, Date.now()).warningAt)
    const history = await visit('history', () => page.locator('nav a[href="#history"]').click())
    assert(history.reports.every((r) => !r.evidence))
    assert(history.generations.filter((run) => run.prompt).length > 1)
    const trace = await visit('traces/tr-84010', () => main.getByText(generations[0].prompt!, { exact: true }).click())
    assert.deepEqual(
        trace.generations.filter((run) => run.prompt).map((run) => run.traceId),
        ['tr-84010'],
    )
    await main.getByText('Response Simulation passed', { exact: true }).waitFor()
    const tool = main.locator('.ops-timeline details').filter({ hasText: 'function.render' })
    await tool.locator('summary').click()
    assert.match(await tool.innerText(), /Parent span tool-1/)
    assert.match(await tool.innerText(), /Not reported/)
    await visit('insights', () => page.locator('nav a[href="#insights"]').click())
    const call = main
        .getByRole('table', { name: 'Forma and Kern operations' })
        .getByRole('row')
        .filter({ hasText: 'function.render' })
    await call.waitFor()
    assert.deepEqual(await call.locator('td').allTextContents(), [
        'Forma',
        'function.render',
        '1',
        '0',
        '42 ms',
        '42 ms',
        '—',
        '—',
    ])
    await visit('traces/tr-84010', () => page.goto(url + '/#traces/tr-84010'))
    await visit('traces/tr-84009', () => main.getByLabel('Generation trace').selectOption('tr-84009'))
    await main.getByText('Response Spawn intersects terrain', { exact: true }).waitFor()
    const bookmarked = await visit('traces/tr-84009', () => page.reload())
    assert.deepEqual(
        bookmarked.generations.filter((run) => run.prompt).map((run) => run.traceId),
        ['tr-84009'],
    )
    await main.getByText('Response Spawn intersects terrain', { exact: true }).waitFor()
    role = 'moderator'
    const restricted = await visit('traces/tr-84010', () =>
        main.getByLabel('Generation trace').selectOption('tr-84010'),
    )
    await main.getByText('Prompt and operation details are restricted.').waitFor()
    assert(restricted.generations.every((run) => !run.prompt && run.operations.every((op) => !op.input && !op.output)))
    role = 'viewer'
    const viewer = await visit('players/p-1001', () => page.goto(url + '/#players/p-1001'))
    await page.getByText('viewer', { exact: true }).waitFor()
    assert.deepEqual(viewer.players, [])
    assert.deepEqual(viewer.reports, [])
    assert.deepEqual(viewer.generations, [])
    assert.equal(await main.getByText('Monthly allocation').count(), 0)
    assert.deepEqual(errors, [])
})
