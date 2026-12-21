import { readFileSync } from 'node:fs'
import { chromium, type Page } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:' + (process.env.VOICE_TEST_PORT || '5189')
const browser = await chromium.launch({
    channel: 'msedge',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'],
})
const errors: string[] = []
async function player(name: string, width: number) {
    const page = await browser.newPage({ viewport: { width, height: 820 } })
    page.setDefaultTimeout(16000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('response', (r) => {
        if (r.url().endsWith('/party/voice') && !r.ok()) console.log('voice response', r.status())
    })
    const res = await page.request.post(origin + '/api/auth/sign-up/email', {
        headers: { origin },
        data: { name, email: randomUUID() + '@example.com', password: randomUUID() },
    })
    assert.ok(res.ok(), 'sign up ' + res.status())
    const { token } = await (await page.request.get(origin + '/api/auth/token')).json()
    const headers = { authorization: 'Bearer ' + token }
    const { code } = await (await page.request.get(origin + '/api/me', { headers })).json()
    await page.addInitScript(() => {
        if (location.href === 'about:blank') return
        const pcs: RTCPeerConnection[] = []
        const tracks: MediaStreamTrack[] = []
        Object.assign(window, { pcs, tracks, outputs: [] })
        window.Audio = class extends Audio {
            constructor() {
                super()
                window.outputs.push(this)
            }
        }
        const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
        navigator.mediaDevices.getUserMedia = async (opts) => {
            const stream = await get(opts)
            tracks.push(...stream.getTracks())
            return stream
        }
        window.RTCPeerConnection = class extends RTCPeerConnection {
            constructor(opts?: RTCConfiguration) {
                super(opts)
                pcs.push(this)
            }
        }
    })
    return {
        page,
        code,
        headers,
        async action(action: string, party?: string, value?: string) {
            const r = await page.request.post(origin + '/api/party', { headers, data: { action, party, value } })
            assert.ok(r.ok(), 'party ' + r.status())
        },
    }
}
const click = (p: Page, name: string) => p.locator('.social-panel').getByRole('button', { name, exact: true }).click()
declare global {
    interface Window {
        outputs: HTMLAudioElement[]
        pcs: RTCPeerConnection[]
        tracks: MediaStreamTrack[]
    }
}
try {
    const a = await player('Ari', 1360),
        b = await player('Bea', 375)
    await a.action('create')
    const { party } = await (await a.page.request.get(origin + '/api/party', { headers: a.headers })).json()
    const signal = (code: string) =>
        b.page.request.post(origin + '/api/party/voice', {
            headers: b.headers,
            data: { code, party: party.id, action: 'join' },
        })
    assert.equal((await signal(b.code)).status(), 403)
    await b.action('join', party.id)
    assert.equal((await signal(a.code)).status(), 403)
    for (const { page } of [a, b]) {
        await page.goto(origin)
        await page.locator('.social-trigger').click()
        await page.getByRole('tab', { name: 'Party' }).click()
        assert.equal(await page.evaluate(() => window.tracks.length), 0)
        await click(page, 'Join voice')
        await page.getByText('Mic muted', { exact: true }).waitFor()
        assert.equal(await page.evaluate(() => window.tracks[0].enabled), false)
        await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'F8' })))
        assert.equal(await page.evaluate(() => window.tracks[0].enabled), false)
        await page.keyboard.down('F7')
        await page.getByText('Mic on', { exact: true }).waitFor()
        await page.keyboard.up('F7')
        await page.getByText('Mic muted', { exact: true }).waitFor()
        await page.keyboard.press('F9')
        await page.getByText('Enable voices', { exact: true }).waitFor()
        await page.keyboard.press('F9')
        await page.keyboard.press('F8')
    }
    for (const { page } of [a, b]) {
        await page.locator('.party-voice').getByText('Connected', { exact: true }).waitFor()
        await page.waitForFunction(async () => {
            const stats = await window.pcs.at(-1)!.getStats()
            return [...stats.values()].some(
                (s) => s.type === 'inbound-rtp' && s.kind === 'audio' && s.bytesReceived > 0 && s.totalAudioEnergy > 0
            )
        })
        assert.ok(await page.locator('.social-panel').evaluate((e) => e.scrollWidth <= e.clientWidth))
    }
    await click(a.page, 'Mute Bea')
    await click(a.page, 'Mute mic')
    assert.equal(await a.page.evaluate(() => window.tracks[0].enabled), false)
    await click(a.page, 'Leave voice')
    assert.equal(await a.page.evaluate(() => window.tracks[0].readyState), 'ended')
    await b.page.getByText('Waiting for others to join voice.').waitFor()
    // Exercise the real cross-origin game adapter, including its in-match mic control.
    await click(b.page, 'Leave voice')
    const keys = readFileSync(new URL('../vendor/hoprift-sdk/voice-keys.js', import.meta.url), 'utf8').replace(
        'export function',
        'function'
    )
    const lobby = 'http://127.0.0.1:5189'
    for (const { page } of [a, b]) {
        await page.goto('about:blank')
        // Preserve the registered local Castaway origin when testing on an alternate Vite port.
        if (origin !== lobby)
            await page.route(lobby + '/**', (route) =>
                route.continue({ url: route.request().url().replace(lobby, origin) })
            )
    }
    const audioFrame = (page: Page) => page.frames().find((f) => f.url().includes('social.html'))!
    for (const [game, port, room] of [
        ['apex', '5192', 'ABCDEF:' + 'a'.repeat(48)],
        ['riptide', '5193', 'ABCDEF'],
        ['castaway', '5195', 'A'.repeat(32)],
    ]) {
        const enabled = game === 'castaway'
        await a.action('switch', party.id, game)
        const { party: state } = await (await a.page.request.get(origin + '/api/party', { headers: a.headers })).json()
        assert.equal(state.proximityVoice, enabled)
        const published = await a.page.request.post(origin + '/api/party', {
            headers: a.headers,
            data: { action: 'room', launch: state.launch, party: party.id, value: room },
        })
        assert.equal(published.status(), 200)
        if (!enabled) {
            const denied = await a.page.request.post(origin + '/api/party/voice', {
                headers: a.headers,
                data: {
                    action: 'join',
                    party: party.id,
                    code: a.code,
                    nearby: true,
                    position: { launch: state.launch, xyz: [0, 0, 0] },
                },
            })
            assert.equal(denied.status(), 403)
        }
        for (const { page } of [a, b]) {
            await page.goto('http://127.0.0.1:' + port + '/robots.txt')
            await page.setContent(
                '<body><script src="' +
                    lobby +
                    '/hoprift-social.js"></script><script>' +
                    keys +
                    '; window.x=0; HopriftSocial.mount("' +
                    game +
                    '",{bindVoiceKeys,voicePosition:()=>({x:window.x,y:0,z:0}),enter(m){m.joined()},leave(){}})</script>'
            )
            const overlay = page.frameLocator('#hoprift-social')
            await overlay.locator('.social-trigger').click()
            await overlay.getByRole('tab', { name: 'Party' }).click()
            await overlay.getByRole('button', { name: 'Join voice' }).click()
            await overlay.getByRole('button', { name: 'Unmute mic' }).waitFor()
            const proximity = overlay.getByRole('button', { name: 'Use proximity' })
            if (enabled) await proximity.click()
            else assert.equal(await proximity.count(), 0)
            await overlay.getByRole('button', { name: 'Unmute mic' }).click()
        }
        if (!enabled) {
            for (const { page } of [a, b])
                await audioFrame(page).waitForFunction(
                    () =>
                        window.pcs.at(-1)?.connectionState === 'connected' &&
                        window.pcs.at(-1)?.getSenders()[0]?.track?.enabled
                )
            for (const { page } of [a, b]) {
                await audioFrame(page).getByRole('button', { name: 'Leave voice' }).click()
                await page.goto('about:blank')
            }
        }
        console.log(game, enabled ? 'proximity available' : 'party voice only')
    }
    const fa = audioFrame(a.page),
        fb = audioFrame(b.page)
    for (const f of [fa, fb])
        await f.waitForFunction(
            () => window.outputs.at(-1)?.volume === 1 && window.pcs.at(-1)?.getSenders()[0]?.track?.enabled
        )
    await a.page.evaluate(() => Object.assign(window, { x: 17.5 }) && true)
    await fb.waitForFunction(() => window.outputs.at(-1)?.volume === 0.5)
    await a.page.evaluate(() => Object.assign(window, { x: 36 }) && true)
    for (const f of [fa, fb])
        await f.waitForFunction(
            () => window.outputs.at(-1)?.volume === 0 && window.pcs.at(-1)?.getSenders()[0]?.track?.enabled === false
        )
    await a.page.evaluate(() => {
        document.body.dataset.gameState = 'playing'
    })
    const quick = a.page.getByRole('button', { name: 'Mic on · Mute' })
    await quick.click()
    await quick.waitFor({ state: 'detached' })
    await a.page.keyboard.down('F7')
    await quick.waitFor()
    await a.page.keyboard.up('F7')
    await quick.waitFor({ state: 'detached' })
    await a.page.keyboard.down('F7')
    await quick.waitFor()
    await a.page.evaluate(() => window.dispatchEvent(new Event('blur')))
    await quick.waitFor({ state: 'detached' })
    await a.page.keyboard.up('F7')
    await a.page.keyboard.press('F8')
    await quick.waitFor()
    await b.action('leave', party.id)
    await fb.waitForFunction(() => window.tracks[0].readyState === 'ended')
    assert.deepEqual(errors, [])
    console.log(
        'PASS party membership, opt-in, bidirectional audio energy, global voice keys, proximity attenuation, sender gating, mute, disconnect and party exit'
    )
} finally {
    await browser.close()
}
