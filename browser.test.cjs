const { chromium } = require('playwright-core'),
    assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
;(async () => {
    const b = await chromium.launch({ channel: 'msedge', headless: true })
    const email = 'browser' + randomUUID() + '@example.com',
        password = randomUUID()
    try {
        const p = await b.newPage({ viewport: { width: 1440, height: 940 } })
        p.setDefaultTimeout(7500)
        const errs = []
        p.on('pageerror', (err) => {
            console.log(err.message)
            errs.push(err.message)
        })
        await p.goto('http://127.0.0.1:5189/')
        await p.click('button[data-play="apex"]')
        await p.waitForSelector('dialog.auth[open]')
        assert.equal(p.url(), 'http://127.0.0.1:5189/')
        await p.keyboard.press('Escape')
        await p.click('.account-button')
        await p.click('.auth-switch button:text-is("Sign up")')
        await p.getByRole('textbox', { name: 'Player name' }).pressSequentially('TestPilot')
        await p.fill('[name=email]', email)
        await p.fill('[name=password]', password)
        await p.click('dialog .primary')
        await p.waitForSelector('dialog', { state: 'hidden' })
        await p.reload()
        await p.waitForSelector('.account-button:has-text("TestPilot")')
        await p.click('.account-button')
        await p.click('.player-links button:text-is("Settings")')
        await p.getByRole('textbox', { name: 'Player name' }).fill('Pilot Two')
        await p.click('.panel button:text-is("Save profile")')
        await p.waitForSelector('.dashboard [role=status]')
        await p.click('.player-links button:text-is("My stats")')
        await p.click('.apex .expand')
        await p.waitForSelector('.breakdown h4')
        await p.click('.player-links button:text-is("Friends")')
        await p.waitForSelector('.panel code')
        await p.click('.player-links button:text-is("Settings")')
        await p.fill('[name=currentPassword]', password)
        await p.fill('[name=newPassword]', password + 'abcd')
        await p.click('.panel button:text-is("Change password")')
        await p.waitForSelector('.dashboard [role=status]')
        await p.click('.player-id button')
        await p.waitForSelector('.dashboard', { state: 'hidden' })
        await p.click('.account-button')
        await p.fill('[name=email]', email)
        await p.fill('[name=password]', password + 'abcd')
        await p.click('dialog .primary')
        await p.waitForSelector('dialog', { state: 'hidden' })
        for (const w of [1440, 1024, 768, 390, 320]) {
            await p.setViewportSize({ width: w, height: 820 })
            await p.click('.account-button')
            assert(
                await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
                'overflow ' + w
            )
            await p.keyboard.press('Escape')
        }
        await p.click('nav a[href="/games"]')
        for (const [id, title] of [
            ['apex', 'Apex Rush'],
            ['riptide', 'Riptide'],
        ]) {
            const game = p
            await p.click(`.catalog button[data-play="${id}"]`)
            await game.waitForURL(id === 'apex' ? 'http://127.0.0.1:5192/' : 'http://127.0.0.1:5193/', {
                waitUntil: 'domcontentloaded',
                timeout: 20000,
            })
            game.on('pageerror', (err) => errs.push(err.message))
            await game.waitForSelector(id === 'apex' ? 'canvas' : '#mode', {
                state: 'attached',
                timeout: 30000,
            })
            console.log(game.url(), await game.title())
            assert((await game.title()).includes(title))
            assert(await game.evaluate(() => !window.opener))
            assert(await game.evaluate(() => !!window.hopriftStorage))
            const key = id === 'apex' ? 'apex-name' : 'riptide.name'
            await game.evaluate((k) => window.hopriftStorage.setItem(k, 'Pilot'), key)
            await game.waitForFunction(
                async (k) => (await (await fetch('/hoprift/progress')).json()).state[k] === 'Pilot',
                key
            )
            await game.reload({ waitUntil: 'domcontentloaded' })
            assert.equal(await game.evaluate((k) => window.hopriftStorage.getItem(k), key), 'Pilot')
            await game.goto('http://127.0.0.1:5189/games')
        }
        await p.click('.account-button')
        await p.click('dialog .link')
        await p.waitForSelector('dialog', { state: 'hidden' })
        for (const port of [5192, 5193]) {
            const url = 'http://127.0.0.1:' + port
            assert.equal((await p.request.get(url + '/')).status(), 401)
            assert.equal((await p.request.get(url + '/hoprift/progress')).status(), 401)
        }
        console.log('Game session revocation OK')
        assert.deepEqual(errs, [])
    } finally {
        await b.close()
    }
})().catch((e) => {
    console.error(e)
    process.exitCode = 1
})
