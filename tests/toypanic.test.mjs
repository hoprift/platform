import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {stripTypeScriptTypes} from 'node:module'
import {runInNewContext} from 'node:vm'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {available,titles,trustedGameOrigin} from '../src/features/games/registry.ts'
import {socialClient} from '../src/features/games/party.ts'
import {hopriftGame} from '../vendor/hoprift-sdk/hoprift.ts'

const lobby='http://127.0.0.1:5189'
const game='http://127.0.0.1:5196'
const live='https://hoprift.com'
const id='toypanic'

test('Toy Panic launches only from the development lobby to the first-party game server', async()=>{
    assert.equal(titles[id],'Toy Panic')
    assert.ok(available(id,lobby))
    assert.ok(available(id,'http://localhost:5189'))
    assert.ok(!available(id,live))
    assert.ok(trustedGameOrigin(id,game,lobby,true))
    assert.ok(!trustedGameOrigin(id,'http://127.0.0.1:4321',lobby,true))
    assert.ok(!trustedGameOrigin(id,game,live,true))
    const sdk=hopriftGame(id,async(path,method)=>{
        assert.equal(path,'/api/games/toypanic/launch')
        assert.equal(method,'POST')
        return {url:game,ticket:'fixture'}
    })
    assert.deepEqual(await sdk.launch(),{url:game,ticket:'fixture'})
})

test('Toy Panic has a local searchable Party card and is absent on the public platform', async t=>{
    const server=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
    t.after(async()=>{delete globalThis.location;await server.close()})
    globalThis.location=new URL(lobby)
    const {Catalog}=await server.ssrLoadModule('/src/pages/catalog.tsx')
    const render=(query,category)=>renderToStaticMarkup(createElement(Catalog,{query,category,filter(){}}))
    const html=render('Toy Panic','party')
    assert.match(html,/<article id="toypanic" data-category="party">/)
    assert.match(html,/data-play="toypanic"/)
    assert.match(html,/4–9 players/)
    assert.match(html,/toypanic-preview.webm/)
    assert.match(render('Apex','all'),/<article hidden="" id="toypanic"/)
    globalThis.location=new URL(live)
    assert.doesNotMatch(render('','all'),/toypanic|Toy Panic|data-filter="party"/)
})

test('selection, invitations and starts respect the nine-seat limit',async t=>{
    globalThis.location=new URL(lobby)
    t.after(()=>{delete globalThis.location})
    const party={id:'p',members:Array(8).fill({code:'x'}),game:id,room:'A'.repeat(32),launch:'start',playerMode:'multiplayer',maxPlayers:9}
    const api=socialClient(async()=>({party}))
    const post=(action,value)=>api('/api/party','POST',{action,value,party:'p'})
    await post('game',id)
    await post('invite','ninth')
    party.members.push({code:'ninth'})
    await post('start',id)
    await assert.rejects(post('invite','tenth'))
    await assert.rejects(post('switch','apex'))
    assert.equal((await api('/api/party')).party.room,party.room)
    globalThis.location=new URL(live)
    await assert.rejects(post('game',id))
    assert.equal((await api('/api/party')).party.room,null)
})

test('nine-seat Social adapter routes match, voice keys, nearby position and navigation',async()=>{
    const source=stripTypeScriptTypes(readFileSync('src/entries/hoprift-social.ts','utf8'))
    const events={}, messages=[], matches=[], navigation=[]
    const frame={style:{},contentWindow:{postMessage:m=>messages.push(m)}}
    let tick,voice
    const window={addEventListener(type,fn){events[type]=fn},setInterval(fn){tick=fn;return 5},clearInterval(){tick=null}}
    const document={currentScript:{src:lobby+'/hoprift-social.js'},body:{dataset:{},append(){}},getElementById(){},createElement:()=>frame,querySelectorAll:()=>[]}
    runInNewContext(source,{URL,window,document,MutationObserver:class {observe(){}},location:{assign:url=>navigation.push(url)}})
    window.HopriftSocial.mount(id,{
        enter:m=>matches.push(m),leave(){},
        bindVoiceKeys(send){voice=send;return ()=>{voice=null}},
        voicePosition:()=>({x:4,y:1,z:-2})
    },{playerMode:'multiplayer',maxPlayers:9})
    const message=data=>events.message({source:frame.contentWindow,origin:lobby,data:{channel:'hoprift',...data}})
    frame.onload()
    assert.equal(messages[0].maxPlayers,9)
    message({type:'panel',members:9,open:false})
    assert.match(frame.style.width,/273px/)
    const invite={type:'match',game:id,launch:'party',size:9,name:'Guest',host:false,room:'A'.repeat(32)}
    message({...invite,size:10})
    assert.equal(matches.length,0)
    message(invite)
    message(invite)
    assert.equal(matches.length,1)
    matches[0].joined()
    message({type:'mic',joined:true,nearby:true})
    voice('mute')
    assert.equal(messages.at(-1).type,'voiceKey')
    tick()
    assert.deepEqual([...messages.at(-1).xyz],[4,1,-2])
    message({type:'mic',joined:false,nearby:false})
    assert.equal(tick,null)
    assert.equal(voice,null)
    message({type:'switch',game:id,launch:'next',size:9})
    await Promise.resolve()
    assert.deepEqual(navigation,[lobby+'/?play=toypanic'])
})
