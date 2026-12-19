import assert from 'node:assert/strict'
import test from 'node:test'
import { withPreview } from './preview.ts'
import { preview } from 'vite'
import type { Action } from '../contracts.ts'

test('Ops console against the local mock API', async (t) => {
    const page = await withPreview(t)
    const main = page.getByRole('main')
    async function open(slug: string) {
        if (page.viewportSize()!.width <= 900) await page.getByLabel('Toggle navigation').click()
        const link = page.locator('nav a[href="#' + slug + '"]')
        await link.click()
        await link.and(page.locator('[aria-current="page"]')).waitFor({ state: 'attached' })
    }

    await t.test('browse and search community games across publication states', async () => {
        await open('games')
        await main.getByLabel('Game source').selectOption('community')
        const rows = main.locator('tbody tr')
        assert.equal(await rows.filter({ hasText: 'Apex Rush' }).count(), 0)
        const search = main.getByLabel('Search games')
        for (const [status, query, name] of [
            ['draft', 'RUNNER', 'Reef Runner'],
            ['unpublished', 'forge', 'Skyforge'],
            ['published', 'neon', 'Neon Drift'],
        ] as const) {
            await main.getByLabel('Status', { exact: true }).selectOption(status)
            await search.fill(query)
            assert.equal(await rows.count(), 1)
            assert((await rows.innerText()).includes(name))
            await search.clear()
        }
    })

    await t.test('moderate players, reports and games and find the decision in the audit log', async () => {
        async function apply(action: Action, reason: string, status: string) {
            await main.getByRole('combobox', { name: 'Action' }).selectOption(action)
            const button = main.getByRole('button', { name: /^Apply/ })
            assert(await button.isDisabled(), 'Reason is required')
            await main.getByLabel('Reason').fill(reason)
            await button.click()
            await main.getByText(status, { exact: true }).waitFor()
        }
        await open('players')
        await main.getByLabel('Search players').fill('novaray@example.test')
        assert.equal(await main.locator('tbody tr').count(), 1)
        await main.getByRole('link', { name: /NovaRay/ }).click()
        await apply('suspend', 'Review chat evidence', 'Suspended')
        await apply('restore', 'Appeal accepted', 'Active')
        await open('reports')
        await main.getByText('Abusive chat').click()
        await main.getByText(/Party chat flagged/).waitFor()
        await apply('warn', 'Chat policy warning', 'Resolved')
        await open('games')
        await main.getByLabel('Search games').fill('Neon Drift')
        await main.getByRole('link', { name: /Neon Drift/ }).click()
        await apply('disable', 'Asset review pending', 'Disabled')
        await apply('restore', 'Assets cleared', 'Published')
        await open('audit')
        await main.getByLabel('Search audit log').fill('Assets cleared')
        await main.getByRole('row').filter({ hasText: 'Assets cleared' }).getByText('disabled → published').waitFor()
        assert.equal(await main.getByText('Asset review pending').count(), 0)
    })

    await t.test('follow a generation through Forma and Kern to the correlated logs and back', async () => {
        await open('history')
        await main.getByLabel('Search generations').fill('tr-84010')
        await main.getByRole('link', { name: /View trace/ }).click()
        assert.equal(await main.getByLabel('Generation trace').inputValue(), 'tr-84010')
        await main.getByText('simulation.validate').waitFor()
        await main.getByText('scene.build', { exact: true }).first().click()
        await main.getByText('Asset request timed out').waitFor()
        await main.getByRole('link', { name: 'View logs' }).click()
        assert.equal(await main.getByLabel('Search logs').inputValue(), 'tr-84010')
        await main.getByLabel('Levels').selectOption('error')
        await main.getByText(/scene\.build failed in/).click()
        await main.getByText(/at scene\.build/).waitFor()
        await main.locator('a[href="#traces/tr-84010"]').first().click()
        await main.getByText('Execution timeline').waitFor()
        assert.equal(await main.getByLabel('Generation trace').inputValue(), 'tr-84010')
    })

    await t.test('filter server instances and compare token usage by service and period', async () => {
        await open('servers')
        await main.getByLabel('Search servers').fill('apex-1')
        await main.getByText('apex-1', { exact: true }).waitFor()
        assert.equal(await main.getByText('apex-2', { exact: true }).count(), 0)
        const metrics = main.getByLabel('Server metrics')
        await metrics.selectOption('Resources')
        await main.getByRole('columnheader', { name: 'Network' }).waitFor()
        await metrics.selectOption('Gameplay')
        await main.getByRole('columnheader', { name: 'Packet loss' }).waitFor()
        await open('tokens')
        await main.getByLabel('Group by').selectOption('Service')
        await main.getByRole('cell', { name: 'Kern' }).waitFor()
        // AI totals include retries. Cached and reasoning counts are already included in input/output.
        await main.getByText('367,012', { exact: true }).waitFor()
        await main.getByText('1,251', { exact: true }).waitFor()
        const buckets = main.getByRole('img', { name: /input .*output/ })
        assert.equal(await buckets.count(), 7)
        await main.getByLabel('Usage period').selectOption('6')
        assert.equal(await buckets.count(), 6)
    })

    await t.test('inspect a health alert, change the activity period and open a trace from search', async () => {
        await open('overview')
        await main.getByLabel('Time range').selectOption('1')
        await main.getByLabel('Activity metric').selectOption('requestsPerSec')
        await main.getByRole('img', { name: /requestsPerSec/ }).waitFor()
        await page.getByRole('button', { name: /Server alerts/ }).click()
        await page.getByRole('link', { name: /riptide-2 is degraded/ }).click()
        assert.equal(await main.getByLabel('Search servers').inputValue(), 'riptide-2')
        await page.getByLabel('Open search').click()
        await page.getByRole('searchbox', { name: 'Search console' }).fill('tr-84010')
        await page.getByRole('link', { name: /tr-84010/ }).click()
        await main.getByText('Execution timeline').waitFor()
    })

    await t.test('all ten views fit desktop and mobile', async () => {
        for (const width of [1440, 390]) {
            await page.setViewportSize({ width, height: 900 })
            for (const slug of [
                'overview',
                'games',
                'servers',
                'logs',
                'players',
                'reports',
                'tokens',
                'history',
                'traces',
                'audit',
            ]) {
                await open(slug)
                await page.evaluate(() => document.fonts.ready)
                assert(
                    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                    slug + ' at ' + width,
                )
            }
        }
    })
    await t.test('configure alerts from the bell and follow a saved disconnect rule after reload', async () => {
        const bell = page.getByRole('button', { name: /Server alerts/ })
        await bell.click()
        await page.getByRole('button', { name: 'Configure alerts' }).click()
        const editor = page.getByRole('dialog', { name: 'Configure alerts' })
        await editor.getByLabel('Performance degradation').uncheck()
        await editor.getByLabel('Disconnect threshold').fill('28')
        const save = editor.getByRole('button', { name: 'Save alert rules' })
        assert(await save.isDisabled())
        await editor.getByLabel('Reason').fill('Watch disconnects during maintenance')
        await save.click()
        await editor.waitFor({ state: 'hidden' })
        await page.reload()
        await bell.click()
        await page.getByRole('link', { name: /riptide-2 has unusual activity.*28 disconnects/ }).click()
        assert.equal(await main.getByLabel('Search servers').inputValue(), 'riptide-2')
    })
    await t.test('server-selected roles restrict deep links and private fields', async () => {
        for (const role of ['viewer', 'moderator']) {
            process.env.OPS_ROLE = role
            const limited = await preview({ preview: { host: '127.0.0.1', port: 0 } })
            try {
                const url = limited.resolvedUrls!.local[0]
                await page.goto(url + '#players/p-1001')
                await page.getByRole('button', { name: /Server alerts/ }).click()
                assert.equal(await page.getByRole('button', { name: 'Configure alerts' }).count(), 0)
                await page.keyboard.press('Escape')
                if (role === 'viewer') {
                    await main.getByRole('heading', { name: 'Platform overview' }).waitFor()
                    assert.equal(await page.locator('nav a').count(), 4)
                    await page.goto(url + '#games/neon')
                    await main.getByText('Community', { exact: true }).waitFor()
                    assert.equal(await main.getByLabel('Action', { exact: true }).count(), 0)
                } else {
                    await main.getByRole('link', { name: /NovaRay/ }).waitFor()
                    assert.equal(await main.getByText(/@example.test/).count(), 0)
                    assert.equal(await main.locator('option[value=ban]').count(), 0)
                    await page.goto(url + '#traces/tr-84010')
                    await main.getByText(/Prompt and operation details are restricted/).waitFor()
                }
            } finally {
                await limited.close()
            }
        }
    })
})
