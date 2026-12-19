import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import {socialClient} from '../src/features/games/party.ts'

const origin = 'https://hoprift.ahsmus.com'
test('party snapshots and actions require a supported game and capacity', async t => {
    globalThis.location = new URL(origin)
    t.after(() => { delete globalThis.location })
    let party
    const sent = []
    const api = socialClient(async (path, method, data) => {
        if (method === 'POST') sent.push(data.action)
        return {party}
    })
    const post = action => api('/api/party','POST',{action,party:'p',value:party.game})
    for (const [game,size,metadata,ok] of [
        ['apex',6,{},true], ['riptide',4,{},true],
        ['apex',2,{playerMode:'multiplayer',maxPlayers:6},true],
        ['apex',2,{playerMode:'singleplayer',maxPlayers:1},false],
        ['riptide',2,{playerMode:'multiplayer',maxPlayers:6},false],
        ['studio',2,{playerMode:'multiplayer',maxPlayers:4},false],
        ['legacy-project',1,{},false], ['riptide',5,{},false], ['apex',0,{},false],
    ]) {
        party = {id:'p',game,members:Array(size).fill({code:'x'}),recent:true,launch:'old',room:'room',...metadata}
        const snapshot = await api('/api/party')
        assert.equal(snapshot.party.members.length,size)
        assert.equal(snapshot.party.launch,ok?'old':null)
        assert.equal(snapshot.party.recent,ok)
        if (ok) await post('start')
        else await assert.rejects(post('start'))
    }
    await api('/api/friends','POST',{action:'invite'})
    assert.deepEqual(sent,['start','start','start','invite'])
})

test('solo and invalid adapters ignore stale matches, switches and automatic lobby returns', async () => {
    const source = stripTypeScriptTypes(readFileSync('src/entries/hoprift-social.ts','utf8'))
    for (const [game,options] of [['apex',{playerMode:'singleplayer',maxPlayers:1}],
        ['riptide',{playerMode:'multiplayer',maxPlayers:9}],['studio',undefined]]) {
        const events = {}, sent = [], actions = []
        const frame = {style:{},contentWindow:{postMessage:m=>sent.push(m)}}
        const window = {addEventListener(type,fn){events[type]=fn},hopriftGame:{}}
        const document = {currentScript:{src:origin+'/hoprift-social.js'},body:{dataset:{},append(){}},
            getElementById(){},createElement:()=>frame,querySelectorAll:()=>[]}
        runInNewContext(source,{URL,window,document,MutationObserver:class {observe(){}},location:{assign:url=>actions.push(url)}})
        window.HopriftSocial.mount(game,{enter:m=>actions.push(m),leave:()=>actions.push('leave')},options)
        frame.onload()
        assert.equal(sent[0].playerMode,'singleplayer')
        assert.equal(sent[0].maxPlayers,1)
        for (const type of ['profile','match','switch','lobby'])
            events.message({source:frame.contentWindow,origin,data:{channel:'hoprift',type,name:'Ada',
                game:type==='switch'?'apex':game,launch:'old',size:2,host:true}})
        await Promise.resolve()
        assert.equal(window.hopriftGame.player.name,'Ada')
        assert.deepEqual(actions,[])
    }
})

test('solo play in a party keeps social access and blocks shared actions including old links', async () => {
    const calls = []
    const api = socialClient(async (path, method, data) => {
        calls.push([path,data?.action])
        return {party:{id:'p',game:null,members:[{code:'a'}]}}
    }, () => true)
    for (const action of ['join','invite','start','switch','game','create'])
        await assert.rejects(api('/api/party','POST',{action,party:'p',value:'apex'}))
    await api('/api/friends','POST',{action:'invite'})
    await api('/api/party','POST',{action:'message',party:'p',value:'hello'})
    assert.deepEqual(calls,[['/api/friends','invite'],['/api/party','message']])
})
