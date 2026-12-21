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
    const host = 'http://127.0.0.1:5192/'
    await click(b.page, 'Leave voice')
    const keys = readFileSync(new URL('../vendor/hoprift-sdk/voice-keys.js', import.meta.url), 'utf8').replace(
        'export function',
        'function'
    )
    for (const { page } of [a, b]) {
        await page.goto(host + 'robots.txt')
        await page.setContent(
            '<body><script src="' +
                origin +
                '/hoprift-social.js"></script><script>' +
                keys +
                '; window.x=0; HopriftSocial.mount("apex",{bindVoiceKeys,voicePosition:()=>({x:window.x,y:0,z:0}),enter(m){m.joined();if(m.host)m.ready("ABCDEF:' +
                'a'.repeat(48) +
                '")},leave(){}})</script>'
        )
        const overlay = page.frameLocator('#hoprift-social')
        await overlay.locator('.social-trigger').click()
        await overlay.getByRole('tab', { name: 'Party' }).click()
        await overlay.getByRole('button', { name: 'Join voice' }).click()
        await overlay.getByRole('button', { name: 'Use proximity' }).click()
        await overlay.getByRole('button', { name: 'Unmute mic' }).click()
    }
    const audioFrame = (page: Page) => page.frames().find((f) => f.url().includes('social.html'))!
    const fa = audioFrame(a.page),
        fb = audioFrame(b.page)
    await fa.getByText('Out of range', { exact: true }).waitFor()
    await a.action('game', party.id, 'apex')
    await a.action('start', party.id, 'apex')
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
