const { chromium } = require('playwright-core')
const assert = require('node:assert/strict')
const { preview } = require('vite')

async function testLanding() {
    const server = await preview({
        preview: { host: '127.0.0.1', port: 4190, strictPort: false },
    })
    let browser
    try {
        browser = await chromium.launch({ channel: 'msedge', headless: true })
        const page = await browser.newPage({ hasTouch: true })
        page.setDefaultTimeout(5000)
        const errors = []
        page.on('pageerror', error => errors.push(error))
        await page.route('**/api/**', route => route.fulfill({ status: 401, json: {} }))
        await page.goto(server.resolvedUrls.local[0])
        await page.evaluate(() => document.fonts.ready)
        for (const width of [1440, 1024, 768, 641, 390, 320]) {
            await page.setViewportSize({ width, height: 900 })
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width)
            assert(await page.evaluate(() => document.querySelector('.mascot img').naturalWidth > 0))
            if (process.env.LANDING_SHOTS) {
                await page.screenshot({ path: process.env.LANDING_SHOTS + '/hoprift-' + width + '.png' })
            }
            await page.click('.account-button')
            await page.waitForSelector('dialog[open]')
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            await page.keyboard.press('Escape')
        }
        assert.equal(await page.innerText('.account-button'), 'Sign in')
        await page.click('.mascot')
        await page.waitForSelector('.confetti')
        await page.click('.question:nth-child(2) button')
        await page.waitForSelector('header.scrolled')
        assert.equal((await page.locator('header').boundingBox()).y, 0)
        await page.waitForSelector('#answer-1:not([inert])')
        await page.click('.question:nth-child(2) button')
        await page.waitForSelector('#answer-1[inert]')
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.click('nav a[href="#about"]')
        await page.waitForSelector('.principles')
        for (const width of [1440, 981, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 900 })
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'About overflow at ' + width)
            if (process.env.LANDING_SHOTS && [1440, 320].includes(width)) {
                await page.screenshot({ path: process.env.LANDING_SHOTS + '/about-' + width + '.png', fullPage: true })
            }
        }
        await page.click('.meet a')
        await page.waitForSelector('.machine')
        await page.tap('.machine')
        await page.tap('.machine')
        await page.waitForSelector('[data-phase=early]')
        await page.focus('.machine')
        await page.keyboard.press('Space')
        await page.waitForSelector('[data-phase=go]')
        await page.keyboard.press('Space')
        await page.waitForSelector('[data-phase=result]')
        const best = await page.textContent('.record strong')
        assert.match(best, /^\d+ ms$/)
        await page.reload()
        await page.waitForSelector('.machine')
        assert.equal(await page.textContent('.record strong'), best)
        if (process.env.LANDING_SHOTS) {
            await page.setViewportSize({ width: 1440, height: 900 })
            await page.locator('.challenge').screenshot({ path: process.env.LANDING_SHOTS + '/challenge.png' })
        }
        await page.click('.machine')
        await page.waitForSelector('[data-phase=go]')
        await page.click('.machine')
        await page.waitForSelector('[data-phase=result]')
        await page.tap('.machine')
        await page.waitForSelector('[data-phase=go]')
        await page.tap('.machine')
        await page.waitForSelector('[data-phase=result]')
        for (const hash of ['how-it-works', 'games']) {
            await page.click('nav a[href="#' + hash + '"]')
            await page.waitForSelector(hash === 'games' ? '.game-browser' : '.steps')
            for (const width of [1440, 1024, 981, 768, 641, 390, 320]) {
                await page.setViewportSize({ width, height: 900 })
                assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), hash + ' overflow ' + width)
                if (process.env.LANDING_SHOTS && [1440, 320].includes(width)) {
                    await page.screenshot({path: process.env.LANDING_SHOTS + '/' + hash + '-' + width + '.png',fullPage:true})
                }
            }
            await page.click('footer [data-account]')
            await page.waitForSelector('dialog[open]')
            await page.keyboard.press('Escape')
        }
        await page.waitForSelector('#apex')
        await page.click('[data-filter=racing]')
        assert(await page.isHidden('#riptide'))
        await page.click('[data-filter=shooter]')
        assert(await page.isHidden('#apex'))
        await page.click('[data-filter=all]')
        assert(await page.isVisible('#apex'))
        assert.equal(await page.locator('.heart').count(), 0)
        await page.keyboard.press('/')
        await page.keyboard.type('rip')
        await page.waitForSelector('#riptide')
        assert(await page.isHidden('#apex'))
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await page.click('nav a[href="#start"]')
        await page.waitForSelector('.hero')
        assert.deepEqual(errors, [])
        console.log('Landing page passed')
    } finally {
        await browser?.close()
        await server.close()
    }
}
testLanding()
