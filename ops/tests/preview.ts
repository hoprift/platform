import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import type { TestContext } from 'node:test'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

export async function withPreview(t: TestContext) {
    process.env.OPS_ROLE = 'admin'
    const server = await preview({ preview: { host: '127.0.0.1', port: 0 } })
    t.after(() => server.close())
    const brave = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
    const executablePath = process.env.BRAVE_PATH || (existsSync(brave) ? brave : undefined)
    const browser = await chromium.launch({ executablePath })
    t.after(() => browser.close())
    const context = await browser.newContext()
    context.setDefaultTimeout(5000)
    const errors: Error[] = []
    context.on('weberror', (event) => errors.push(event.error()))
    const page = await context.newPage()
    await page.goto(server.resolvedUrls!.local[0])
    await page.getByText('Mock data', { exact: true }).waitFor()
    t.after(() => assert.deepEqual(errors, []))
    return page
}
