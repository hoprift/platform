import type { Request, Route } from 'playwright-core'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

async function test() {
    const browser = await chromium.launch(process.env.BRAVE_PATH
        ? { executablePath: process.env.BRAVE_PATH }
        : { channel: 'msedge' })
    try {
        const page = await browser.newPage()
        page.setDefaultTimeout(5000)
        const errors: (Error | string)[] = []
        page.on('pageerror', e => errors.push(e))
        page.on('crash', () => errors.push('Browser tab crashed'))
        const home = process.env.HOPRIFT_TEST_URL || 'http://127.0.0.1:5189/'
        const dialog = page.locator('dialog.auth')
        const name = page.getByRole('textbox', { name: 'Player name' })
        await page.goto(home)
        await page.click('.account-button')
        await page.click('.auth-switch button:text-is("Sign up")')
        assert.equal(await name.getAttribute('autocomplete'), 'off')
        await name.pressSequentially('Moska', { delay: 220 })
        assert.equal(await name.inputValue(), 'Moska')
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        let session = (route: Route) => route.fulfill({ status: 503 })
        let submitted!: {name: string}
        let profileTrace: string | undefined
        let updated!: {name: string}
        await page.route('**/api/**', route => {
            const path = new URL(route.request().url()).pathname
            if (path === '/api/auth/get-session') return session(route)
            if (path === '/api/auth/providers') return route.fulfill({ json: [] })
            if (path === '/api/auth/sign-up/email') submitted = route.request().postDataJSON()
            if (path === '/api/friends') return route.fulfill({ json: [
                { code: 'TEST-124', name: 'Sam', accepted: true },
            ] })
            if (path.endsWith('/leaderboard')) return route.fulfill({ status: 503 })
            const stats = { played: 24, wins: 9, best: 2380 }
            if (path === '/api/games/apex') return route.fulfill({json: {
                stats, revision: 1, achievements: ['First win'], inventory: []
            }})
            if (path === '/api/me') {
                profileTrace = route.request().headers().traceparent
                if (route.request().method() === 'PUT') updated = route.request().postDataJSON()
                return route.fulfill({ json: { name: updated?.name ?? 'Max', plan: 'Free', credits: 80, avatar: 'violet', code: 'TEST-123',
                    moderationWarningAt: Date.UTC(2026, 9, 21, 12),
                    games: [{id:'apex', title:'Apex Rush', stats}] } })
            }
            return route.fulfill({ json: { token: 'test' } })
        })
        await page.goto(home, { waitUntil: 'networkidle' })
        assert.equal(await dialog.isVisible(), false)
        let release!: () => void
        const delay = new Promise<void>(resolve => { release = resolve })
        session = async route => {
            await delay
            await route.fulfill({ json: { user: {} } })
        }
        await page.reload()
        await page.click('.account-button')
        await page.click('.auth-switch button:text-is("Sign up")')
        await name.pressSequentially('Max', { delay: 100 })
        release()
        await page.waitForLoadState('networkidle')
        assert.equal(await name.inputValue(), 'Max')
        assert.equal(await name.evaluate(el => el === document.activeElement), true)
        assert.equal(page.url(), home)
        for (const width of [1440, 1024, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 800 })
            assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth &&
                document.documentElement.scrollWidth <= innerWidth), 'overflow at ' + width)
        }
        await page.fill('[name=email]', 'max@example.com')
        await page.fill('[name=password]', 'TestPasswort')
        await page.click('[aria-label="Show password"]')
        assert.equal(await page.getAttribute('[name=password]', 'type'), 'text')
        await page.click('dialog .primary')
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(submitted.name, 'Max')
        assert(!('playerTag' in submitted))
        assert.equal(await page.locator('.account-button').innerText(), 'Max')
        const avatar = page.locator('.account-button .player-avatar')
        const color = await avatar.getAttribute('data-color')
        assert.equal(await page.locator('.lobby [data-color="' + color + '"]').count(), 1)
        assert(await avatar.locator('svg').isVisible())
        await page.click('.account-button')
        await page.waitForSelector('.dashboard')
        assert.match(profileTrace ?? '', /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/)
        await page.getByText('Moderation warning', { exact: true }).waitFor()
        assert.equal(await page.getByRole('link', { name: 'Go to Studio' }).getAttribute('href'),
            home === 'http://127.0.0.1:5189/' ? 'http://127.0.0.1:5194/' : 'https://studio.hoprift.ahsmus.com/')
        assert.equal(await page.getAttribute('.player-id .player-avatar', 'data-color'), color)
        assert.equal(await dialog.isVisible(), false)
        assert.equal(await page.innerText('.apex .rate b'), '38%')
        assert.equal(await page.innerText('.riptide .rate b'), '—')
        for (const width of [1440, 980, 768, 390, 320]) {
            await page.setViewportSize({width,height:900})
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Profile overflow ' + width)
            if (process.env.LANDING_SHOTS && [1440,320].includes(width))
                await page.screenshot({path: process.env.LANDING_SHOTS + '/profile-' + width + '.png',fullPage:true})
        }
        await page.click('.apex .expand')
        await page.waitForSelector('.breakdown [role=alert]')
        await page.getByText('First win').waitFor()
        await page.click('.player-links button:text-is("Friends")')
        await page.waitForSelector('.panel code')
        await page.waitForSelector('.friend-row .player-avatar svg')
        assert.equal(page.url(), home + 'profile')
        assert.equal(await page.locator('.rift-jump').count(), 0)
        await page.click('.player-links button:text-is("Settings")')
        await page.waitForSelector('.player-links button[aria-pressed=true]:text-is("Settings")')
        assert.equal(page.url(), home + 'profile')
        await page.goBack()
        await page.waitForSelector('.player-links button[aria-pressed=true]:text-is("Friends")')
        await page.goForward()
        await page.waitForSelector('.player-links button[aria-pressed=true]:text-is("Settings")')
        assert.equal(page.url(), home + 'profile')
        assert.equal(await page.locator('.rift-jump').count(), 0)
        assert.equal(await name.getAttribute('autocomplete'), 'off')
        await name.fill('')
        await name.pressSequentially('Pilot', { delay: 150 })
        await page.click('.panel button:text-is("Save profile")')
        await page.waitForSelector('.dashboard [role=status]')
        assert.equal(updated.name, 'Pilot')
        assert(!('playerTag' in updated))
        await name.fill('LongPlayerName0123456789')
        await page.click('.panel button:text-is("Save profile")')
        await page.waitForSelector('.player-id h1:text-is("LongPlayerName0123456789")')
        await page.click('.player-links button:text-is("My stats")')
        await page.waitForSelector('.scorecard')
        assert.equal(page.url(), home + 'profile')
        assert.equal(await page.locator('.rift-jump').count(), 0)
        await page.reload()
        await page.waitForSelector('.scorecard')
        assert.equal(await avatar.getAttribute('data-color'), color)
        assert.equal(await page.getAttribute('.player-id .player-avatar', 'data-color'), color)
        for (const width of [320, 761, 981, 1061, 1440]) {
            await page.setViewportSize({ width, height: 900 })
            assert(await page.evaluate(() => {
                const bar = document.querySelector('.bar')!
                return document.documentElement.scrollWidth <= innerWidth && bar.scrollWidth <= bar.clientWidth
            }), 'Long player name at ' + width)
        }
        for (const tab of ['friends', 'settings']) {
            await page.goto(home + '#' + tab)
            await page.waitForSelector('.player-links button[aria-pressed=true]:text-matches("^' + tab + '$", "i")')
            assert.equal(page.url(), home + 'profile')
        }
        await page.reload()
        await page.waitForSelector('.player-links button[aria-pressed=true]:text-is("Settings")')
        await page.click('nav a[href="/games"]')
        await page.waitForSelector('.game-browser')
        assert.equal(page.url(), home + 'games')
        session = route => route.fulfill({ json: null })
        await page.route('**/api/auth/token', route => route.fulfill({ status: 401, json: {} }))
        await page.goto(home + 'games')
        await page.reload()
        await page.locator('button[data-play="apex"]:visible').first().click()
        await dialog.waitFor()
        assert.equal(page.url(), home + 'games')
        assert.match(await dialog.innerText(), /Apex Rush/)
        await page.keyboard.press('Escape')
        await dialog.waitFor({state:'hidden'})
        await page.goto(home + '?play=apex')
        assert.equal(await page.locator('header, .hero').count(), 0)
        await page.unroute('**/api/auth/token')
        await dialog.waitFor()
        assert.match(await dialog.innerText(), /Apex Rush/)
        session = route => route.fulfill({ json: { user: {} } })
        const calls: string[] = []
        page.on('request', request => {
            if (request.url().startsWith(home + 'api/')) calls.push(new URL(request.url()).pathname)
        })
        for (const [game, origin] of [
            ['apex', 'https://racing.ahsmus.com'],
            ['riptide', 'https://shooter.ahsmus.com'],
            ['apex', 'http://127.0.0.1:5192'],
        ]) {
            const path = '/hoprift/start'
            await page.route(home + 'api/games/' + game + '/launch', route =>
                route.fulfill({ json: { url: origin + '/', ticket: 'test-ticket' } }))
            await page.route(origin + '/**', route =>
                route.fulfill({ contentType: 'text/html', body: '<title>Game</title>' }))
            const request = page.waitForRequest(req => req.url().startsWith(origin + '/'))
            await page.goto(home + '?play=' + game, { waitUntil: 'commit' })
            const navigation = await request
            assert.deepEqual(calls.splice(0), ['/api/auth/token', '/api/games/' + game + '/launch'])
            assert.equal(navigation.url(), origin + path)
            assert.equal(navigation.method(), 'POST')
            assert.equal(navigation.postData(), 'ticket=test-ticket')
            await page.waitForURL(origin + path)
        }
        for (const [game, origin] of [['apex','http://127.0.0.1:5192'], ['riptide','https://shooter.ahsmus.com']]) {
          for (const section of ['.catalog', '.spread', 'footer']) {
            await page.goto(section === '.catalog' ? home + 'games' : home)
            await page.waitForSelector('.social-floating')
            const documents: string[] = []
            const record = (req: Request) => { if (req.isNavigationRequest()) documents.push(req.url()) }
            page.on('request', record)
            await page.locator(`${section} button[data-play="${game}"]`).click()
            await page.waitForURL(origin + '/hoprift/start')
            page.off('request', record)
            assert.deepEqual(documents, [origin + '/hoprift/start'])
            assert.equal(page.context().pages().length, 1)
          }
        }
        assert.deepEqual(errors, [])
        console.log('Account UI OK')
    } finally {
        await browser.close()
    }
}
test().catch(error => {
    console.error(error)
    process.exitCode = 1
})
