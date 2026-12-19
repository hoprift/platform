import assert from 'node:assert/strict'
import test from 'node:test'
import { withPreview } from './preview.ts'
import { preview } from 'vite'
import type { Action, Snapshot } from '../contracts.ts'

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
        const search = main.getByLabel('Search audit log')
        for (const query of [' RILEY CHEN ', 'p-1001', 'req-9300', 'active']) {
            await search.fill(query)
            await main.getByText('Repeated personal attacks in chat.').waitFor()
        }
        await search.fill('req-9300')
        await main.getByLabel('Actions', { exact: true }).selectOption('warn')
        await main.getByLabel('Outcomes').selectOption('Failure')
        await main.getByText('No audit records match these filters.').waitFor()
        await main.getByLabel('Outcomes').selectOption('Success')
        assert.equal(await main.locator('tbody tr').count(), 1)
    })

    await t.test('follow a generation through Forma and Kern to the correlated logs and back', async () => {
        await open('history')
        const search = main.getByLabel('Search generations')
        // Two prompts in the same game and session must retain their own operation totals.
        await search.fill('tr-84004')
        await main.getByRole('cell', { name: /^11,152\s*51 charged$/ }).waitFor()
        await search.fill('tr-84010')
        await main.getByRole('cell', { name: /^6,272\s*24 charged$/ }).waitFor()
        await main.getByRole('link', { name: /View trace/ }).click()
        assert.equal(await main.getByLabel('Generation trace').inputValue(), 'tr-84010')
        await main.getByText('6,272 · 24 charged', { exact: true }).waitFor()
        await main.getByText('Request Forma · 0 images', { exact: true }).waitFor()
        await main.getByText('Response Simulation passed', { exact: true }).waitFor()
        await main.getByText('simulation.validate').waitFor()
        await main.getByText('scene.build', { exact: true }).first().click()
        await main.getByText('Asset request timed out').waitFor()
        await main.getByText('Error timeout · ASSET_TIMEOUT', { exact: true }).waitFor()
        await main.getByText('scene.build', { exact: true }).last().click()
        await main.getByText('Fallback secondary_provider · Reason ASSET_TIMEOUT', { exact: true }).waitFor()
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
        await main.getByRole('cell', { name: 'Kern', exact: true }).waitFor()
        // AI totals include retries. Cached and reasoning counts are already included in input/output.
        await main.getByText('367,012', { exact: true }).waitFor()
        await main.getByText('1,251', { exact: true }).waitFor()
        const failures = main.locator('.token-stat').filter({ hasText: 'AI tokens on failed runs' })
        assert.equal(await failures.locator('strong').innerText(), '45,320')
        assert.match(await failures.innerText(), /23,680 tokens on failed steps · 37,720 tokens on all retries/)
        const buckets = main.getByRole('img', { name: /input .*output/ })
        assert.equal(await buckets.count(), 7)
        await main.getByLabel('Usage period').selectOption('6')
        assert.equal(await buckets.count(), 6)
        // The six-hour window includes a cancelled run and a successful run with a failed first attempt.
        assert.equal(await failures.locator('strong').innerText(), '15,500')
        assert.match(await failures.innerText(), /4,224 tokens on failed steps · 2,624 tokens on all retries/)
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

    await t.test('all console views fit desktop and mobile', async () => {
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
                'insights',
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
    await t.test('group usage by model, service and service-qualified operation', async (t) => {
        await open('tokens')
        await page.route('**/api/ops', async (route) => {
            const response = await route.fetch()
            const data: Snapshot = await response.json()
            data.generations = data.generations.slice(0, 3)
            // Studio and Forma both run scene.build, and Forma retries the first call.
            Object.assign(data.generations[0].operations[0], {
                name: 'scene.build',
                model: 'Planner',
                config: 'temperature 0.8',
                costUsd: 0.00001,
            })
            data.generations[1].operations[1].costUsd = 1
            // The final retry is exactly one quarter of this trace's cost.
            const calls = data.generations[2].operations
            calls[0].costUsd = 0.002
            calls[1].costUsd = 0.025
            calls[2].costUsd = 0.009
            calls[2].retry = true
            await route.fulfill({ response, json: data })
        })
        t.after(() => page.unroute('**/api/ops'))
        await page.reload()
        async function totals(group: string) {
            await main.getByLabel('Group by').selectOption(group)
            return main
                .getByRole('table', { name: 'Cost breakdown' })
                .locator('tbody tr')
                .evaluateAll((rows) =>
                    Object.fromEntries(
                        rows.map((row) => {
                            const cells = row.querySelectorAll('td')
                            return [cells[0].textContent, cells[4].textContent]
                        }),
                    ),
                )
        }
        assert.deepEqual(await totals('Model'), { 'Atlas 3': '20,460', 'Atlas 3 Mini': '7,216', Planner: '1,312' })
        assert.equal((await totals('Configuration'))['temperature 0.8'], '1,312')
        await main.getByText('<$0.0001', { exact: true }).waitFor()
        assert.deepEqual(await totals('Service'), { Studio: '7,216', Forma: '15,456', Kern: '6,316' })
        assert.deepEqual(await totals('Operation'), {
            'Studio · scene.build': '1,312',
            'Studio · plan.edit': '5,904',
            'Forma · scene.build': '15,456',
            'Kern · simulation.validate': '6,316',
        })
        const costs = main.getByRole('table', { name: 'Expensive operations' })
        await costs.getByText('$0.0090 · High', { exact: true }).waitFor()
        const outlier = costs.getByRole('row').filter({ hasText: 'tr-84009' })
        assert.equal(await outlier.locator('.badge').innerText(), '$1.0000 · High')
        const retries = costs.getByRole('row').filter({ hasText: 'tr-84010' })
        assert.equal(await retries.locator('.badge').innerText(), '$0.0086 · High')
        await retries.getByRole('link').click()
        assert.equal(await main.getByLabel('Generation trace').inputValue(), 'tr-84010')
        await main.locator('.ops-timeline summary').first().click()
        await main.getByText('Model Planner · Configuration temperature 0.8').waitFor()
        const build = main.locator('.ops-timeline details').nth(2)
        await build.locator('summary').click()
        assert.match(await build.innerText(), /Asset modified · terrain\.mesh/)
        assert.match(await build.innerText(), /Asset removed · terrain\.old-material/)
        assert.match(await build.innerText(), /Component created · checkpoint/)
        await open('history')
        for (const term of ['planner', 'temperature 0.8']) {
            await main.getByLabel('Search generations').fill(term)
            assert.equal(await main.locator('tbody tr').count(), 1)
            await main.getByText('Atlas 3, Planner').waitFor()
        }
    })
    await t.test('server environment stays distinct on narrow screens', async (t) => {
        const viewport = page.viewportSize()!
        t.after(() => page.setViewportSize(viewport))
        await page.setViewportSize({ width: 320, height: 640 })
        const colors = new Set<string>()
        for (const [environment, label] of [
            ['mock', 'Mock data'],
            ['staging', 'Staging'],
            ['production', 'Production'],
        ] as const) {
            if (environment !== 'mock') {
                await page.route(
                    '**/api/ops',
                    async (route) => {
                        const response = await route.fetch()
                        await route.fulfill({ response, json: { ...(await response.json()), environment } })
                    },
                    { times: 1 },
                )
                await page.reload()
            } else {
                await page.goto(new URL('/?environment=production#overview', page.url()).href)
            }
            const badge = page.locator('.environment.' + environment)
            await badge.waitFor()
            assert.equal(await badge.innerText(), label)
            await page.evaluate(() => document.fonts.ready)
            colors.add(
                await badge.evaluate((element) => {
                    const rect = element.getBoundingClientRect()
                    if (rect.left < 0 || rect.right > innerWidth || element.scrollWidth > element.clientWidth) {
                        throw Error('Environment label clipped')
                    }
                    return getComputedStyle(element).backgroundColor
                }),
            )
        }
        assert.equal(colors.size, 3)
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
