import { chromium } from 'playwright-core'
import { stripTypeScriptTypes } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// Real local WebRTC links, synthetic microphones and in-memory signaling.
// No accounts, microphone audio, public ICE servers or HTTP requests required.
const browser = await chromium.launch({
    channel:'msedge',
    args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--mute-audio'],
})
try {
    const page = await browser.newPage()
    const source = stripTypeScriptTypes(readFileSync('vendor/hoprift-sdk/voice.ts','utf8'))
    await page.route('**/*', route => route.request().url().endsWith('/voice.js')
        ? route.fulfill({ contentType:'text/javascript', body:source })
        : route.fulfill({ contentType:'text/html', body:'<!doctype html><title>Toy Panic voice test</title>' }))
    await page.goto('http://127.0.0.1:5189/')
    const counts = await page.evaluate(async () => {
        const { partyVoice } = await import('/voice.js')
        const online = new Set(), mailbox = new Map(), states = new Map()
        async function api(_, __, {action, code, signals}) {
            if (action === 'leave') return online.delete(code)
            online.add(code)
            for (const signal of signals) mailbox.set(code + ':' + signal.to, signal)
            return { session:code, peers:[...online].filter(other=>other!==code).map(other=>{
                const key = other + ':' + code
                const signal = mailbox.get(key)
                mailbox.delete(key)
                return {code:other, session:other, signal, nearby:false, gain:1}
            }) }
        }
        const clients = Array.from({length:9},(_,i)=>partyVoice(api,'toypanic',String(i),state=>states.set(i,state)))
        try {
            await Promise.all(clients.map(client=>client.join()))
            const end = performance.now() + 20000
            while (true) {
                const counts = clients.map((_,i)=>states.get(i).peers.filter(peer=>peer.connected).length)
                if (counts.every(n=>n===8) || performance.now()>end) return counts
                await new Promise(resolve=>setTimeout(resolve,200))
            }
        } finally {
            clients.forEach(client=>client.leave())
        }
    })
    console.log('Connected voice peers per participant:',counts)
    assert.deepEqual(counts,Array(9).fill(8))
} finally {
    await browser.close()
}
