import assert from 'node:assert/strict'
import test from 'node:test'
import type { Operation, Snapshot } from '../contracts.ts'
import { withPreview } from './preview.ts'

test('Insights ranks operations across generations by frequency, latency and spend', async (t) => {
    const page = await withPreview(t)
    await page.route('**/api/ops', async (route) => {
        const response = await route.fetch()
        const data: Snapshot = await response.json()
        const [first, second] = data.generations
        first.at = data.now
        second.at = data.now - 48 * 3_600_000
        function call(
            service: Operation['service'],
            name: string,
            durationMs: number,
            costUsd: number,
            retry = false,
        ): Operation {
            return {
                service,
                name,
                durationMs,
                costUsd,
                retry,
                startMs: 0,
                status: 'success',
                input: '',
                output: '',
                inputTokens: 0,
                outputTokens: 0,
                cachedTokens: 0,
                reasoningTokens: 0,
            }
        }
        // The 19th of 20 Kern calls sets the nearest-rank p95, independently of the maximum.
        first.operations = [
            ...Array.from({ length: 18 }, () => call('Kern', 'render', 10, 0.01)),
            call('Forma', 'render', 100, 0.15),
            call('Studio', 'compose', 900, 1),
        ]
        second.operations = [
            call('Kern', 'render', 520, 0.01),
            call('Kern', 'render', 300, 0.01, true),
            call('Forma', 'render', 100, 0.15),
            call('Forma', 'patch', 200, 0.05),
        ]
        data.generations = [first, second]
        await route.fulfill({ response, json: data })
    })
    await page.reload()
    await page.locator('nav a[href="#insights"]').click()
    const rank = page.getByLabel('Rank operations by')
    const rows = page.getByRole('table', { name: 'Forma and Kern operations' }).locator('tbody tr')
    await rows.first().waitFor()
    const kern = ['Kern', 'render', '20', '1', '50 ms', '300 ms', '$0.2000', '$0.0100']
    const forma = ['Forma', 'render', '2', '0', '100 ms', '100 ms', '$0.3000', '$0.1500']
    const patch = ['Forma', 'patch', '1', '0', '200 ms', '200 ms', '$0.0500', '$0.0500']
    async function checkOrder(...expected: string[][]) {
        const actual = await rows.evaluateAll((elements) =>
            elements.map((row) => Array.from(row.children, (cell) => cell.textContent?.trim())),
        )
        assert.deepEqual(actual, expected)
    }
    await checkOrder(kern, forma, patch)
    await rank.selectOption('meanMs')
    await checkOrder(patch, forma, kern)
    await rank.selectOption('p95Ms')
    await checkOrder(kern, patch, forma)
    await rank.selectOption('cost')
    await checkOrder(forma, kern, patch)
    await rank.selectOption('meanCost')
    await checkOrder(forma, patch, kern)
    await page.getByLabel('Insights period').selectOption('24')
    await checkOrder(
        ['Forma', 'render', '1', '0', '100 ms', '100 ms', '$0.1500', '$0.1500'],
        ['Kern', 'render', '18', '0', '10 ms', '10 ms', '$0.1800', '$0.0100'],
    )
})
