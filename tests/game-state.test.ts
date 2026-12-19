import { chromium } from 'playwright-core'
import { createServer } from 'vite'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

// Use the real game clients and embedded Social UI with a local test profile.
const servers: import('vite').ViteDevServer[] = []
async function serve(root: string, port: number) {
    const server = await createServer({
        root: resolve(root), server: { host: '127.0.0.1', port, strictPort: true, watch: null },
    })
    servers.push(server)
    await server.listen()
}
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-unsafe-swiftshader'] })
try {
    await serve('.', 5189)
    for (const [root, port] of [['../racing', 5192], ['../shooter', 5193]] as const) {
        await serve(root, port)
        const page = await browser.newPage()
        page.setDefaultTimeout(45000)
        page.on('pageerror', e => console.error(e.message))
        await page.route('**/api/**', route => route.fulfill({ json: route.request().url().endsWith('/friends') ? [] : {
            token: 'test', name: 'Pilot', code: 'TEST-123', invites: [],
        }}))
        const party = page.locator(port === 5192
            ? '#partyOpen,#joinCode,#createParty,#joinParty,#copyInvite'
            : '#party,#party-create,#party-join,#party-code,#party-copy')
        let release!: () => void
        const loading = new Promise<void>(resolve => { release = resolve })
        await page.route('**/social.html*', async route => {
            await loading
            await route.continue()
        }, { times: 1 })
        await page.goto('http://127.0.0.1:' + port + '/?party=ABC123#invite=test', { waitUntil: 'domcontentloaded' })
        await page.locator('#hoprift-social').waitFor({ state: 'attached' })
        assert.equal(await party.count(), 0)
        assert.equal(await page.locator('#party:modal,#party-entry:modal').count(), 0)
        release()
        const trigger = page.frameLocator('#hoprift-social').locator('.social-trigger')
        await trigger.waitFor()
        assert.equal(await party.count(), 0)
        await page.click(port === 5192 ? '#start' : '#play')
        await page.waitForSelector('body[data-game-state=playing]')
        await page.waitForSelector('#hoprift-social', { state: 'hidden' })
        await page.keyboard.press('F4')
        // Apex reports playing during the flyover but only accepts pause from the countdown onward.
        if (port === 5192) await page.waitForSelector('body[data-mode=count], body[data-mode=race]')
        await page.keyboard.press('Escape')
        await page.waitForSelector('body[data-game-state=paused]')
        await trigger.waitFor()
        await trigger.click()
        await page.frameLocator('#hoprift-social').getByLabel('Close social').click()
        await page.click(port === 5192 ? '#start' : '#resume')
        await page.waitForSelector('body[data-game-state=playing]')
        await page.waitForSelector('#hoprift-social', { state: 'hidden' })
        console.log(root, 'play, pause, Social and resume passed')
        await page.route('**/social.html*', route => route.abort(), { times: 1 })
        await page.reload({ waitUntil: 'domcontentloaded' })
        await page.locator('#hoprift-social').waitFor({ state: 'attached' })
        await page.waitForTimeout(5500)
        assert.equal(await party.count(), 0)
        if (port === 5193) assert.ok(await page.locator('#duel-mode').evaluate(button => (button as HTMLElement).hidden))
        console.log(root, 'no independent party access when Social fails')
        // Only a launch from the embedded Hoprift session should initiate a join.
        const game = port === 5192 ? 'apex' : 'riptide'
        const invite = 'a'.repeat(48)
        const room = game === 'apex' ? '123456:' + invite : '123456'
        await page.route('**/api/party', route => route.fulfill({ json: {
            invites: [], party: {
                id: 'group', game, launch: 'launch', room, leader: 'HOST', messages: [],
                members: [{ code: 'HOST', name: 'Leader' }, { code: 'TEST-123', name: 'Pilot' }],
            },
        }}))
        await page.route('**/party-ticket', route => route.fulfill({ body: 'ticket' }))
        const joined = Promise.withResolvers<{code: string, name: string, invite?: string}>()
        await page.routeWebSocket('**/party-ws', socket => socket.onMessage(data => {
            const message = JSON.parse(data.toString())
            if (message.type === 'join') joined.resolve(message)
        }))
        await page.goto('http://127.0.0.1:' + port + '/', { waitUntil: 'domcontentloaded' })
        let timeout: NodeJS.Timeout
        const message = await Promise.race([
            joined.promise,
            new Promise<never>((_, reject) => {
                timeout = setTimeout(() => reject(Error(game + ' did not join')), 45000)
            }),
        ]).finally(() => clearTimeout(timeout))
        assert.equal(message.code, '123456')
        assert.equal(message.name, 'Pilot')
        if (game === 'apex') assert.equal(message.invite, invite)
        assert.doesNotMatch(page.url(), /[?&]party=|#invite=/)
        console.log(root, 'Hoprift match join passed')
        await page.close()
    }
} finally {
    await browser.close()
    await Promise.all(servers.map(server => server.close()))
}
