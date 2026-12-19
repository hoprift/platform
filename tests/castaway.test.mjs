import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { runInNewContext } from 'node:vm'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
import { available, titles, trustedGameOrigin } from '../src/features/games/registry.ts'
import { hopriftGame } from '../vendor/hoprift-sdk/hoprift.ts'

const lobby = 'http://127.0.0.1:5189'
const game = 'http://127.0.0.1:5195'
const live = 'https://hoprift.ahsmus.com'

test('Castaway uses the local SDK launch route and only accepts the configured game origin', async () => {
    assert.equal(titles.castaway, 'Castaway')
    assert.ok(available('castaway', lobby))
    assert.ok(!available('castaway', live))
    assert.ok(!available('unknown', lobby))
    assert.ok(trustedGameOrigin('castaway', game, lobby, true))
    assert.ok(!trustedGameOrigin('castaway', game, live, true))
    assert.ok(!trustedGameOrigin('castaway', 'http://127.0.0.1:5193', lobby, true))
    const sdk = hopriftGame('castaway', async (path, method) => {
        assert.equal(path, '/api/games/castaway/launch')
        assert.equal(method, 'POST')
        return { url: game, ticket: 'fixture' }
    })
    assert.deepEqual(await sdk.launch(), { url: game, ticket: 'fixture' })
})

test('the local catalog shows a searchable six-player card and preview', async () => {
    const server = await createServer({ server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true } })
    try {
        globalThis.location = new URL(lobby)
        const { Catalog } = await server.ssrLoadModule('/src/pages/catalog.tsx')
        const render = (query, category) => renderToStaticMarkup(createElement(Catalog, {query, category, filter(){}}))
        const html = render('Castaway','survival')
        assert.match(html, /<article id="castaway" data-category="survival">/)
        assert.match(html, /data-play="castaway"/)
        assert.match(html, /1–6 players/)
        assert.match(html, /castaway-preview.webm/)
        assert.match(render('Apex','all'), /<article hidden="" id="castaway"/)
        globalThis.location = new URL(live)
        const preview = render('Castaway','survival')
        assert.match(preview, /<article id="castaway" data-category="survival">/)
        assert.match(preview, /class="preview-card"/)
        assert.doesNotMatch(preview, /data-play="castaway"/)
    } finally {
        delete globalThis.location
        await server.close()
    }
})

test('Social routes a party invitation to Castaway and joins the announced six-seat room only once', async () => {
    const source = stripTypeScriptTypes(readFileSync('src/entries/hoprift-social.ts', 'utf8'))
    const events = {}, sent = [], navigation = [], matches = []
    const frame = { style: {}, contentWindow: {postMessage: (data, origin) => sent.push([data,origin])} }
    const window = { addEventListener(type, fn) { events[type] = fn } }
    const document = { currentScript: {src:lobby+'/hoprift-social.js'}, body: {dataset:{},append(){}},
        getElementById(){}, createElement:()=>frame, querySelectorAll:()=>[] }
    runInNewContext(source, {URL, window, document, MutationObserver:class {observe(){}},
        location: {assign:url=>navigation.push(url)} })
    window.HopriftSocial.mount('castaway', {enter:match=>matches.push(match), leave(){}}, {playerMode:'multiplayer',maxPlayers:6})
    const message = (data, origin=lobby) => events.message({source:frame.contentWindow,origin,data:{channel:'hoprift',...data}})
    frame.onload()
    assert.equal(sent[0][0].game,'castaway')
    assert.equal(sent[0][1],lobby)
    const invitation = {type:'match',game:'castaway',launch:'invitation',size:6,name:'Ada',host:false,room:'A'.repeat(32)}
    message(invitation,game)
    message({...invitation,room:null})
    assert.equal(matches.length,0)
    message(invitation)
    message(invitation)
    assert.equal(matches.length,1)
    assert.equal(matches[0].size,6)
    assert.equal(matches[0].room,invitation.room)
    matches[0].joined()
    assert.equal(sent.at(-1)[0].type,'joined')
    message({type:'switch',game:'castaway',launch:'next',size:7})
    await Promise.resolve()
    assert.deepEqual(navigation,[])
    message({type:'switch',game:'castaway',launch:'next',size:6})
    await Promise.resolve()
    assert.deepEqual(navigation,[lobby+'/?play=castaway'])
})

test('local party selection, invitation limits and start use six Castaway seats', async () => {
    const { socialClient } = await import('../src/features/games/party.ts')
    const party = { id:'crew', members:Array.from({length:5}, (_,i)=>({code:String(i)})), game:'castaway', launch:'next', room:'B'.repeat(32) }
    const actions=[]
    const api = socialClient(async (_path, method, data) => {
        if (method === 'POST') actions.push(data.action)
        return { party }
    })
    const post = (action, value) => api('/api/party','POST',{action,value,party:'crew'})
    try {
        globalThis.location=new URL(lobby)
        await post('game','castaway')
        await post('invite','sixth')
        party.members.push({code:'sixth'})
        assert.equal((await api('/api/party')).party.room, party.room)
        await post('start','castaway')
        await assert.rejects(post('invite','seventh'))
        assert.deepEqual(actions,['game','invite','start'])
        globalThis.location=new URL(live)
        assert.equal((await api('/api/party')).party.room, null)
        await assert.rejects(post('game','castaway'))
    } finally {
        delete globalThis.location
    }
})
