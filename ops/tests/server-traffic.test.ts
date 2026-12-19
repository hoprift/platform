import assert from 'node:assert/strict'
import test from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('active traffic includes degraded instances and follows the server filters', async (t) => {
    const page = await withPreview(t)
    const data: Snapshot = await (await page.request.get(new URL('/api/ops', page.url()).href)).json()
    const [first, second, third] = data.servers
    data.servers = [
        { ...first, status: 'healthy', sessions: 1000, matches: 300 },
        { ...second, status: 'degraded', sessions: 250, matches: 50 },
        { ...third, status: 'offline', sessions: 0, matches: 0, players: 0 },
    ]
    data.history.at(-1)!.matches = 350
    await page.route('**/api/ops', (route) => route.fulfill({ json: data }))
    await page.reload()
    const main = page.getByRole('main')
    await main.getByText('1,250 active sessions').waitFor()
    const matches = main.locator('section').filter({ has: page.getByRole('heading', { name: 'Active matches' }) })
    assert.equal(await matches.locator('strong').innerText(), '350')
    await main.getByRole('link', { name: 'View servers' }).click()
    const totals = main.getByRole('group', { name: 'Filtered server totals' })
    async function check(instances: string, matches: string, sessions: string) {
        assert.deepEqual(await totals.locator('span').allTextContents(), [
            'Active instances ' + instances,
            'Active matches ' + matches,
            'Active sessions ' + sessions,
        ])
    }
    await totals.waitFor()
    await check('2 of 3', '350', '1,250')
    await main.getByLabel('Server health').selectOption('degraded')
    await check('1 of 1', '50', '250')
    await main.getByLabel('Server health').selectOption('offline')
    await check('0 of 1', '0', '0')
    await main.getByLabel('Search servers').fill(second.id)
    await check('0 of 0', '0', '0')
})
