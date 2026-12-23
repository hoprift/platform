import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { preview } from 'vite'

async function testLanding() {
    const server = await preview({
        preview: { host: '127.0.0.1', port: 4190, strictPort: false },
    })
    let browser
    try {
        browser = await chromium.launch(process.env.BRAVE_PATH
            ? { executablePath: process.env.BRAVE_PATH }
            : { channel: 'msedge' })
        const page = await browser.newPage({ hasTouch: true })
        page.setDefaultTimeout(5000)
        const errors: Error[] = []
        page.on('pageerror', error => errors.push(error))
        await page.route('**/api/**', route => route.fulfill({ status: 401, json: {} }))
        await page.goto(server.resolvedUrls!.local[0])
        await page.evaluate(() => document.fonts.ready)
        for (const width of [1440, 1024, 768, 641, 390, 320]) {
            await page.setViewportSize({ width, height: 900 })
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Overflow at ' + width)
            assert(await page.evaluate(() => {
                const active = document.querySelector('nav [aria-current]')
                return getComputedStyle(active!, '::before').backgroundColor !== 'rgba(0, 0, 0, 0)'
                    && document.querySelector('nav')!.scrollWidth <= document.querySelector('nav')!.clientWidth
            }), 'Navigation at ' + width)
            assert(await page.evaluate(() => document.querySelector<HTMLImageElement>('.mascot img')!.naturalWidth > 0))
            if (process.env.LANDING_SHOTS) {
                await page.screenshot({ path: process.env.LANDING_SHOTS + '/hoprift-' + width + '.png' })
            }
            await page.click('.account-button')
            await page.waitForSelector('dialog[open]')
            assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
            await page.keyboard.press('Escape')
        }
        await page.click('.hero-actions .cta')
        await page.waitForSelector('.idea textarea:focus')
        await page.waitForSelector('.star-dash[data-phase=ready]', { timeout: 8500 })
        await page.keyboard.type('ice / snow')
        await page.keyboard.press('Enter')
        await page.waitForSelector('.companion[data-mood=working]')
        await page.waitForSelector('.star-dash[data-world=ice][data-phase=ready]')
        await page.tap('.launch')
        await page.keyboard.press('Escape')
        await page.waitForSelector('.star-dash[data-phase=paused]')
        await page.tap('.launch')
        for (let i = 0; i < 5; i++) await page.tap('.collect')
        await page.getByText('All 5 stars collected!').waitFor()
        assert.equal(await page.inputValue('.idea textarea'), 'ice / snow')
        assert(await page.isVisible('.companion[data-mood=happy]'))
        for (const idea of ['kart','zombie','island','arena','random','random']) {
            const previous = await page.inputValue('.idea textarea')
            await page.click('[data-idea="' + idea + '"]')
            assert.notEqual(await page.inputValue('.idea textarea'), previous)
            assert(await page.isVisible('.companion[data-mood=curious]'))
        }
        const generator = page.locator('.idea-generator')
        await generator.evaluate(el => el.scrollIntoView({ block: 'center' }))
        await page.waitForSelector('.buddy-pet')
        const reels = generator.locator('.idea-reels button')
        const initial = await reels.allTextContents()
        await reels.first().click()
        await generator.locator('.shuffle-idea').click()
        await page.waitForSelector('.idea-generator[aria-busy=false]')
        const shuffled = await reels.allTextContents()
        assert.equal(shuffled[0], initial[0])
        assert.notEqual(shuffled[1], initial[1])
        assert.notEqual(shuffled[2], initial[2])
        await page.waitForSelector('.buddy-note')
        await generator.locator('.use-idea').click()
        assert.equal(await page.inputValue('.idea textarea'), await generator.locator('.idea-result').textContent())
        await page.waitForSelector('.idea textarea:focus')
        const draft = new URL((await page.getAttribute('#demo-info a','href'))!)
        assert.equal(draft.origin, 'https://studio.hoprift.ahsmus.com')
        assert.deepEqual([...draft.searchParams], [['prompt', await page.inputValue('.idea textarea')]])
        await page.fill('.idea textarea', 'Race &playerMode=multiplayer#invite=123')
        const edited = new URL((await page.getAttribute('#demo-info a','href'))!)
        assert.deepEqual([...edited.searchParams], [['prompt','Race &playerMode=multiplayer#invite=123']])
        assert.equal(edited.hash,'')
        await page.click('.lobby button')
        await page.waitForSelector('.lobby.inviting')
        await page.click('nav a[href="/"]')
        assert.equal(await page.innerText('.account-button'), 'Sign in')
        assert.equal(await page.getAttribute('.audio-toggle', 'aria-pressed'), 'false')
        await page.tap('.audio-toggle')
        assert.equal(await page.getAttribute('.audio-toggle', 'aria-pressed'), 'true')
        await page.click('.mascot')
        await page.waitForSelector('.confetti')
        await page.tap('.mascot')
        await page.tap('.mascot')
        await page.getByText('Combo ×3!').waitFor()
        await page.tap('.audio-toggle')
        for (const id of ['apex', 'riptide']) {
            const preview = page.locator('#' + id + ' .preview')
            await preview.tap()
            await page.waitForFunction(id => document.querySelector<HTMLVideoElement>('#' + id + ' video')!.currentTime > .1, id)
            const video = page.locator('#' + id + ' video')
            if (id === 'riptide') {
                await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('#riptide video')!.ended, null, {timeout: 12000})
                const quality = await video.evaluate(v => {
                    const { totalVideoFrames, droppedVideoFrames } = (v as HTMLVideoElement).getVideoPlaybackQuality()
                    return { totalVideoFrames, droppedVideoFrames }
                })
                console.log('Riptide preview', quality)
                assert(quality.totalVideoFrames > 0)
                assert.equal(await preview.getAttribute('aria-pressed'), 'false')
            } else await preview.tap()
            assert(await video.evaluate(v => v instanceof HTMLVideoElement && v.paused && v.muted))
        }
        await page.click('.island .cta')
        await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('.island-trailer[open] video')!.currentTime > .1)
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('.island-trailer video')!.paused)
        await page.click('.world-controls button:last-child')
        await page.waitForFunction(() => document.querySelector('.world-strip')!.scrollLeft > 100)
        assert(await page.isHidden('.workshop'))
        await page.click('footer a[href="/technology"]')
        await page.waitForSelector('.workshop')
        assert(await generator.isHidden())
        assert(await page.isHidden('.hop-buddy'))
        assert(await page.isHidden('.journey'))
        for (const id of ['kern-shot', 'forma-shot', 'model-shot', 'physics-shot', 'island-shot', 'map-shot']) {
            await page.click('[aria-controls="' + id + '"]')
            await page.click('#' + id + ' .zoom')
            await page.waitForFunction(() => document.querySelector<HTMLImageElement>('.viewer[open] img')!.naturalWidth > 0)
            await page.keyboard.press('Escape')
        }
        await page.click('.build-stages [role=group] button:first-child')
        assert(await page.isVisible('.build-stages img:first-child'))
        await page.click('.build-stages [role=group] button:last-child')
        assert(await page.isVisible('.build-stages img:last-child'))
        await page.click('a[href="/worlds"]')
        const pins = page.locator('.world-pin')
        await pins.nth(1).click()
        assert.equal(await pins.nth(1).getAttribute('aria-pressed'), 'true')
        await pins.first().click()
        assert.equal(await pins.first().getAttribute('aria-pressed'), 'true')
        assert.equal(await page.locator('.world-scenery .current').count(), 1)
        if (process.env.LANDING_SHOTS) {
            await page.emulateMedia({ reducedMotion: 'reduce' })
            await page.locator('.world-strip').evaluate(el => el.scrollTo({left:0, behavior:'instant'}))
            for (const width of [1440,390]) {
                await page.setViewportSize({width,height:900})
                for (const section of ['creator','journey','worlds','spreads','footer-art']) {
                    const target = page.locator('.' + section)
                    await target.scrollIntoViewIfNeeded()
                    await target.evaluate(el => Promise.all([...(el.matches('img') ? [el] : el.querySelectorAll('img'))]
                        .filter(img => img.offsetWidth).map(img => {
                            img.loading = 'eager'
                            return img.decode()
                        })))
                    await target.screenshot({
                        path:process.env.LANDING_SHOTS + '/' + section + width + '.png',
                        style:'header { visibility:hidden }',
                    })
                }
            }
            await page.emulateMedia({ reducedMotion: 'no-preference' })
        }
        let offline = false
        await page.locator('#rankings').scrollIntoViewIfNeeded()
        await page.click('#rankings [data-account]')
        await page.waitForSelector('dialog[open]')
        await page.keyboard.press('Escape')
        offline = true
        await page.route('**/api/games/*/leaderboard', route => route.fulfill(offline ? {status:502} : {
            json: ['Sam', 'Taylor', 'River', 'Robin'].map((name,i) => ({name,score:400-i*100}))
        }))
        await page.reload()
        await page.locator('#rankings').scrollIntoViewIfNeeded()
        await page.waitForSelector('#rankings .rank-head button')
        offline = false
        await page.click('#rankings .rank-head button')
        await page.waitForSelector('.board.riptide li')
        assert.equal(await page.locator('.board li').count(), 6)
        if (process.env.LANDING_SHOTS) {
            await page.setViewportSize({width:1440,height:900})
            await page.locator('#rankings').evaluate(el => el.scrollIntoView({block:'center'}))
            await page.screenshot({path:process.env.LANDING_SHOTS + '/ranks.png'})
        }
        await page.locator('.friends').scrollIntoViewIfNeeded()
        await page.waitForSelector('.friends.arrived')
        await page.evaluate(() => Promise.all(document.querySelector('.friends')!
            .getAnimations({ subtree: true }).map(animation => animation.finished)))
        assert(await page.evaluate(() => [...document.querySelectorAll('.duelist')].every(card =>
            getComputedStyle(card).maskImage === 'none' && parseFloat(getComputedStyle(card).borderWidth) >= 2)))
        if (process.env.LANDING_SHOTS) {
            for (const width of [320, 768, 1440]) {
                await page.setViewportSize({width, height: 900})
                await page.locator('.friends').evaluate(el => el.scrollIntoView({block:'center'}))
                await page.screenshot({path: process.env.LANDING_SHOTS + '/duel-' + width + '.png'})
            }
        }
        await page.click('.friends .cta')
        await page.waitForSelector('dialog[open]')
        await page.keyboard.press('Escape')
        await page.click('.question:nth-child(2) button')
        await page.waitForSelector('header.scrolled')
        assert.equal((await page.locator('header').boundingBox())!.y, 0)
        await page.waitForSelector('#answer-1:not([inert])')
        await page.click('.question:nth-child(2) button')
        await page.waitForSelector('#answer-1[inert]')
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.click('nav a[href="/about"]')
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
        await page.keyboard.press('Escape')
        await page.waitForSelector('.machine[data-phase=paused]')
        await page.tap('.machine')
        await page.tap('.machine')
        await page.waitForSelector('[data-phase=early]')
        await page.focus('.machine')
        await page.keyboard.press('Space')
        await page.waitForSelector('[data-phase=go]')
        await page.keyboard.press('Space')
        await page.waitForSelector('[data-phase=result]')
        const best = await page.textContent('.record strong')
        assert.match(best!, /^\d+ ms$/)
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
        await page.click('nav a[href="/"]')
        await page.waitForSelector('#plans .overview-title')
        assert.equal(await page.locator('.plan:visible').count(), 3)
        assert(await page.isHidden('.packs'))
        await page.click('#heading .balance')
        await page.waitForSelector('nav [aria-current][href="/pricing"]')
        assert.equal(await page.locator('.packs .tokens:visible').count(), 3)
        const icons = page.locator('#plans .hoprift-platform-icon:visible')
        assert.deepEqual(await icons.evaluateAll(elements =>
            Array.from(new Set(elements.map(el => getComputedStyle(el).backgroundPosition.replaceAll('0px', '0%')))).sort()
        ), ['0% 0%', '0% 100%', '100% 0%', '100% 100%'])
        await icons.first().evaluate(async el => {
            const image = new Image()
            image.src = getComputedStyle(el).backgroundImage.slice(5, -2)
            await image.decode()
        })
        assert(await page.isHidden('.catalog'))
        for (const path of ['pricing', 'how-it-works', 'games']) {
            await page.click('nav a[href="/' + path + '"]')
            await page.waitForSelector(path === 'pricing' ? '.packs' : path === 'games' ? '.game-browser .balance' : '.steps')
            for (const width of [1440, 1024, 981, 768, 641, 390, 320]) {
                await page.setViewportSize({ width, height: 900 })
                assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' overflow ' + width)
                if (process.env.LANDING_SHOTS && [1440, 320].includes(width)) {
                    await page.screenshot({path: process.env.LANDING_SHOTS + '/' + path + '-' + width + '.png',fullPage:true})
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
        await page.click('[data-filter=survival]')
        assert(await page.isHidden('#riptide'))
        assert(await page.isVisible('#castaway'))
        await page.tap('#castaway .preview-card')
        await page.waitForFunction(() => document.querySelector<HTMLVideoElement>('#castaway video')!.currentTime > .1)
        await page.keyboard.press('Escape')
        assert(await page.locator('#castaway video').evaluate(el => (el as HTMLVideoElement).paused))
        await page.click('[data-filter=all]')
        assert(await page.isVisible('#apex'))
        assert.equal(await page.locator('.heart').count(), 0)
        await page.keyboard.press('/')
        await page.keyboard.type('rip')
        await page.waitForSelector('#riptide')
        assert(await page.isHidden('#apex'))
        await page.keyboard.press('Escape')
        await page.keyboard.press('Escape')
        await page.click('nav a[href="/"]')
        await page.waitForSelector('.hero')
        const home = server.resolvedUrls!.local[0]
        assert.equal(page.url(), home)
        assert.equal(await page.locator('a[href*="#"]').count(), 0)
        const paths = {
            games: '.game-browser', pricing: '.packs', 'how-it-works': '.steps',
            technology: '.workshop', about: '.principles', profile: '.guest-player',
            create: '.idea textarea:focus', reflex: '.machine:focus', worlds: '.worlds', faq: '.faq',
        }
        for (const [path, selector] of Object.entries(paths)) {
            await page.goto(home + path)
            await page.waitForSelector(selector)
            assert.equal(page.url(), home + path)
        }
        await page.goto(home + '#games')
        await page.waitForSelector('.game-browser')
        assert.equal(page.url(), home + 'games')
        await page.click('nav a[href="/pricing"]')
        await page.waitForSelector('.packs')
        await page.goBack()
        await page.waitForSelector('.game-browser')
        assert.equal(page.url(), home + 'games')
        await page.goForward()
        await page.waitForSelector('.packs')
        assert.equal(page.url(), home + 'pricing')
        assert.deepEqual(errors, [])
        console.log('Landing page passed')
    } finally {
        await browser?.close()
        await server.close()
    }
}
testLanding()
