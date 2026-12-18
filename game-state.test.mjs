import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { resolve } from 'node:path'

// Use the real game clients and embedded Social UI with a local test profile.
const servers = []
async function serve(root, port) {
    const server = await createServer({
        root: resolve(root), server: { host: '127.0.0.1', port, strictPort: true },
    })
    servers.push(server)
    await server.listen()
}
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] })
try {
    await serve('.', 5189)
    for (const [root, port] of [['../racing', 5192], ['../shooter', 5193]]) {
        await serve(root, port)
        const page = await browser.newPage()
        page.setDefaultTimeout(45000)
        page.on('pageerror', e => console.error(e.message))
        await page.route('**/api/**', route => route.fulfill({ json: route.request().url().endsWith('/friends') ? [] : {
            token: 'test', name: 'Pilot', code: 'TEST-123', invites: [],
        }}))
        await page.goto('http://127.0.0.1:' + port + '/')
        const trigger = page.frameLocator('#hoprift-social').locator('.social-trigger')
        await trigger.waitFor()
        if (port === 5192) {
            await page.click('#start')
            await page.click('button[data-mode="classic"]')
        } else await page.click('#play')
        await page.waitForSelector('body[data-game-state=playing]')
        await page.waitForSelector('#hoprift-social', { state: 'hidden' })
        await page.keyboard.press('F4')
        await page.keyboard.press('Escape')
        await page.waitForSelector('body[data-game-state=paused]')
        await trigger.waitFor()
        await trigger.click()
        await page.frameLocator('#hoprift-social').getByLabel('Close social').click()
        await page.click(port === 5192 ? '#start' : '#resume')
        await page.waitForSelector('body[data-game-state=playing]')
        await page.waitForSelector('#hoprift-social', { state: 'hidden' })
        console.log(root, 'play, pause, Social and resume passed')
        await page.close()
    }
} finally {
    await browser.close()
    await Promise.all(servers.map(server => server.close()))
}
