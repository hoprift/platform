const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')

async function test() {
    const browser = await chromium.launch(process.env.BRAVE_PATH
        ? { executablePath: process.env.BRAVE_PATH }
        : { channel: 'msedge' })
    try {
        const page = await browser.newPage()
        page.setDefaultTimeout(5000)
        const errors = []
        page.on('pageerror', e => errors.push(e))
        page.on('crash', () => errors.push('Browser tab crashed'))
        const home = 'http://127.0.0.1:5189/'
        const dialog = page.locator('dialog')
        const name = page.getByRole('textbox', { name: 'Spielername' })
        await page.goto(home)
        await page.click('.account-button')
        await page.click('.auth-switch button:text-is("Registrieren")')
        assert.equal(await name.getAttribute('autocomplete'), 'off')
        await name.pressSequentially('Moska', { delay: 220 })
        assert.equal(await name.inputValue(), 'Moska')
        await page.keyboard.press('Escape')
        await dialog.waitFor({ state: 'hidden' })
        let session = route => route.fulfill({ status: 503 })
        let submitted
        let updated
        await page.route('**/api/**', route => {
            const path = new URL(route.request().url()).pathname
            if (path === '/api/auth/get-session') return session(route)
            if (path === '/api/auth/providers') return route.fulfill({ json: [] })
            if (path === '/api/auth/sign-up/email') submitted = route.request().postDataJSON()
            if (path === '/api/me') {
                if (route.request().method() === 'PUT') updated = route.request().postDataJSON()
                return route.fulfill({ json: { name: updated?.name ?? 'Max', games: [] } })
            }
            return route.fulfill({ json: { token: 'test' } })
        })
        await page.goto(home, { waitUntil: 'networkidle' })
        assert.equal(await dialog.isVisible(), false)
        let release
        const delay = new Promise(resolve => { release = resolve })
        session = async route => {
            await delay
            await route.fulfill({ json: { user: {} } })
        }
        await page.reload()
        await page.click('.account-button')
        await page.click('.auth-switch button:text-is("Registrieren")')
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
        await page.click('[aria-label="Passwort anzeigen"]')
        assert.equal(await page.getAttribute('[name=password]', 'type'), 'text')
        await page.click('dialog .primary')
        await dialog.waitFor({ state: 'hidden' })
        assert.equal(submitted.name, 'Max')
        assert(!('playerTag' in submitted))
        assert.equal(await page.locator('.account-button').innerText(), 'Max')
        await page.click('.account-button')
        assert.equal(await name.getAttribute('autocomplete'), 'off')
        await name.fill('')
        await name.pressSequentially('Pilot', { delay: 150 })
        await page.click('dialog .primary')
        await page.waitForSelector('dialog [role=status]')
        assert.equal(updated.name, 'Pilot')
        assert(!('playerTag' in updated))
        session = route => route.fulfill({ json: null })
        await page.goto(home + '?play=apex')
        await dialog.waitFor()
        assert.match(await dialog.innerText(), /Apex Rush/)
        session = route => route.fulfill({ json: { user: {} } })
        for (const [game, origin, path, method] of [
            ['apex', 'https://racing.ahsmus.com', '/', 'GET'],
            ['riptide', 'https://shooter.ahsmus.com', '/', 'GET'],
            ['apex', 'http://127.0.0.1:5192', '/hoprift/start', 'POST'],
        ]) {
            await page.route(home + 'api/games/' + game + '/launch', route =>
                route.fulfill({ json: { url: origin + '/', ticket: 'test-ticket' } }))
            await page.route(origin + '/**', route =>
                route.fulfill({ contentType: 'text/html', body: '<title>Game</title>' }))
            const request = page.waitForRequest(req => req.url().startsWith(origin + '/'))
            await page.goto(home + '?play=' + game, { waitUntil: 'commit' })
            const navigation = await request
            assert.equal(navigation.url(), origin + path)
            assert.equal(navigation.method(), method)
            assert.equal(navigation.postData(), method === 'POST' ? 'ticket=test-ticket' : null)
            await page.waitForURL(origin + path)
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
