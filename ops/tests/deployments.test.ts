import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('overview lists every published game with its source, even without a server', async (t) => {
    const page = await withPreview(t)
    const data: Snapshot = await (await page.request.get(new URL('/api/ops', page.url()).href)).json()
    const game = data.games.find((game) => game.status === 'published' && !game.creatorId)!
    data.games = [
        game,
        { ...game, id: 'new-game', name: 'New Game', creatorId: 'community' },
        { ...game, id: 'old-game', name: 'Old Game', status: 'unpublished' },
    ]
    await page.route('**/api/ops', (route) => route.fulfill({ json: data }))
    await page.reload()
    const main = page.getByRole('main')
    await main.getByRole('heading', { name: 'Deployed games 2' }).waitFor()
    const rows = main.locator('tbody tr')
    assert.equal(await rows.count(), 2)
    await rows.filter({ hasText: game.name }).getByRole('cell', { name: 'Hoprift' }).waitFor()
    const community = rows.filter({ hasText: 'New Game' })
    await community.getByRole('cell', { name: 'Community' }).waitFor()
    assert.equal(await community.getByRole('link').getAttribute('href'), '#games/new-game')

    data.games = []
    await main.getByRole('button', { name: 'Refresh overview' }).click()
    await main.getByText('No games are deployed.').waitFor()
    assert.equal(await rows.count(), 0)
})
