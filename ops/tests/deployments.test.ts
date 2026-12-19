import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { batchSchema } from '../server/schema.ts'
import { withPreview } from './preview.ts'

test('Kern can ingest a removed Studio project with saves but no deployment or analytics', () => {
    const project = {
        id: 'studio-project',
        name: 'Project',
        creatorId: 'player',
        status: 'removed',
        deployments: [],
        versions: [{ version: '2', at: 100 }],
    }
    const batch = { games: [project] }
    assert.deepEqual(batchSchema.parse(batch), batch)
    assert.equal(
        batchSchema.safeParse({ games: [{ ...project, versions: [{ version: '2', at: -1 }] }] }).success,
        false,
    )
})

test('overview lists every published game with its source, even without a server', async (t) => {
    const page = await withPreview(t)
    const data: Snapshot = await (await page.request.get(new URL('/api/ops', page.url()).href)).json()
    const game = data.games.find((game) => game.status === 'published' && !game.creatorId)!
    data.games = [
        game,
        {
            id: 'new-game',
            name: 'New Game',
            creatorId: 'community',
            revision: '1',
            status: 'published',
            deployments: [{ version: 'release-1', at: 200 }],
            versions: [
                { version: 'save-1', at: 100 },
                { version: 'save-2', at: 300 },
            ],
        },
        { ...game, id: 'old-game', name: 'Old Game', status: 'unpublished' },
    ]
    const run = data.generations.find((run) => run.status === 'success')!
    data.generations = [
        { ...run, gameId: 'new-game', version: 'save-2' },
        { ...run, traceId: 'other-game', gameId: game.id, version: 'save-1' },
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

    await community.getByRole('link').click()
    const saves = main.locator('section').filter({ has: page.getByRole('heading', { name: 'Studio versions' }) })
    await saves.getByText('Saved at').waitFor()
    assert.deepEqual(await saves.locator('tbody td:first-child').allTextContents(), ['save-2', 'save-1'])
    assert.equal(await saves.getByRole('link').count(), 1)
    assert.equal(await saves.getByRole('link', { name: 'save-2' }).getAttribute('href'), '#traces/' + run.traceId)
    const releases = main.locator('section').filter({ has: page.getByRole('heading', { name: 'Deployment history' }) })
    assert.deepEqual(await releases.locator('tbody td:first-child').allTextContents(), ['release-1'])
    assert.equal(await main.locator('.subject-facts').getByText('—', { exact: true }).count(), 3)
    await page.goBack()
    data.games = []
    await main.getByRole('button', { name: 'Refresh overview' }).click()
    await main.getByText('No games are deployed.').waitFor()
    assert.equal(await rows.count(), 0)
})
