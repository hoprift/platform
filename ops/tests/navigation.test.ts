import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('Ops navigation keeps filters separate from record IDs', async (t) => {
    const page = await withPreview(t)
    const main = page.getByRole('main')

    await t.test('a draft with ID deployed opens independently of the published games list', async () => {
        await page.route('**/api/ops', async (route) => {
            const response = await route.fetch()
            const data: Snapshot = await response.json()
            const draft = data.games.find((game) => game.status === 'draft')!
            data.games.push({ ...draft, id: 'deployed', name: 'Test Draft' })
            await route.fulfill({ response, json: data })
        })
        await page.reload()
        await main.getByRole('link', { name: 'View all' }).click()
        const status = main.getByLabel('Status', { exact: true })
        assert.equal(await status.inputValue(), 'published')
        assert.equal(await main.getByText('Test Draft').count(), 0)
        await status.selectOption('draft')
        await main.getByRole('link', { name: /Test Draft/ }).click()
        await main.getByRole('heading', { name: 'Moderation', exact: true }).waitFor()
        await main.getByText('Draft', { exact: true }).waitFor()
        await page.unroute('**/api/ops')
    })

    await t.test('the same alert restores the server after search and health edits', async () => {
        async function openAlert() {
            await page.getByRole('button', { name: /Server alerts/ }).click()
            await page.getByRole('link', { name: /riptide-2 is degraded/ }).click()
            await main.getByRole('link', { name: 'riptide-2' }).waitFor()
        }
        await openAlert()
        const search = main.getByLabel('Search servers')
        const health = main.getByLabel('Server health')
        await search.fill('apex')
        await health.selectOption('healthy')
        await main.getByRole('link', { name: 'apex-1' }).waitFor()
        await openAlert()
        assert.equal(await search.inputValue(), 'riptide-2')
        assert.equal(await health.inputValue(), '')
        assert.equal(await main.locator('tbody tr').count(), 1)
    })

    await t.test('game history opens the matching prompt even without creator metadata', async () => {
        await page.route('**/api/ops', async (route) => {
            const response = await route.fetch()
            const data: Snapshot = await response.json()
            delete data.games.find((game) => game.id === 'neon')!.creatorId
            await route.fulfill({ response, json: data })
        })
        try {
            await page.reload()
            await page.getByRole('navigation').getByRole('link', { name: 'Games', exact: true }).click()
            await main.getByRole('link', { name: /Neon Drift/ }).click()
            await main.getByRole('link', { name: 'Creation history' }).click()
            await main.getByLabel('Search generations').waitFor()
            const rows = main.locator('tbody tr')
            assert.equal(await rows.count(), 4)
            assert.equal(await rows.filter({ hasText: 'Neon Drift' }).count(), 4)
            const prompt = 'Add a checkpoint to a city circuit with neon tunnels.'
            await main.getByRole('link', { name: prompt }).click()
            await main.locator('.trace-summary').getByText(prompt, { exact: true }).waitFor()
            assert.equal(await main.getByLabel('Generation trace').inputValue(), 'tr-84010')
        } finally {
            await page.unroute('**/api/ops')
        }
    })

    await t.test('token usage and creation history show the same six-hour window', async () => {
        await page.getByRole('link', { name: 'Token usage' }).click()
        await main.getByLabel('Usage period').selectOption('6')
        const neon = main.getByRole('row').filter({ hasText: 'Neon Drift' })
        await neon.getByText('6,272', { exact: true }).waitFor()
        await neon.getByRole('link').click()
        const clear = main.getByRole('link', { name: /Clear filter · Neon Drift · Last 6 hours/ })
        await clear.waitFor()
        assert.equal(await main.locator('tbody tr').count(), 1)
        await main.getByRole('cell', { name: /^6,272/ }).waitFor()
        await clear.click()
        await main.getByRole('link', { name: 'Neon Drift' }).nth(3).waitFor()
    })
})
