import type { Route } from 'playwright-core'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import test from 'node:test'

const studio = 'https://studio.hoprift.ahsmus.com'
const platform = 'https://hoprift.ahsmus.com'
const root = '/api/studio/projects'
const project = {id:'legacy-42', title:'Demo', mode:'collect', theme:'Forest', difficulty:'Easy',
    updated:123, runs:0, best:0}
const profile = {code:'A', name:'Alice', plan:'free', credits:12}
const legacy = JSON.stringify([project])
const request = (action: string, payload: object = {}) => ({type:'hoprift.studio.request', requestId:randomUUID(), action, payload})

test('Studio account bridge', {timeout:30000}, async t => {
    const result = await build({configFile:false, logLevel:'error', publicDir:false,
        build:{write:false, rolldownOptions:{input:'account-bridge.html'}}})
    assert('output' in result)
    const { output } = result
    const browser = await chromium.launch(process.env.BRAVE_PATH
        ? {executablePath:process.env.BRAVE_PATH} : {channel:'msedge'})
    t.after(() => browser.close())
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    const calls: [string, string, {project?: typeof project} | null][] = [], errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    let user: typeof profile | null = profile, tokenRequests = 0
    let respond: (route: Route) => void | Promise<void> = route => route.fulfill({json:{projects:[]}})
    await page.route('**/*', async route => {
        const req = route.request()
        const {origin,pathname,search} = new URL(req.url())
        if (origin !== platform) return route.fulfill({contentType:'text/html', body:'<!doctype html>'})
        if (pathname === '/api/auth/token') {
            tokenRequests++
            return user ? route.fulfill({json:{token:'private-' + user.code}}) : route.fulfill({status:401})
        }
        if (pathname.startsWith('/api/')) {
            if (req.headers().authorization !== 'Bearer private-' + user?.code) errors.push('wrong credential')
            if (pathname === '/api/me') return route.fulfill({json:{...user, secret:'private'}})
            calls.push([req.method(), pathname + search, req.postDataJSON()])
            return respond(route)
        }
        const file = output.find(f => '/' + f.fileName === pathname)
        if (!file) return route.abort()
        return route.fulfill({body:file.type === 'chunk' ? file.code : file.source.toString(),
            contentType:file.type === 'chunk' ? 'text/javascript' : 'text/html'})
    })
    await page.addInitScript(({platform,legacy}) => {
        if (location.origin === platform) localStorage.setItem('hoprift.studio.v1.A',legacy)
        window.messages = []
        addEventListener('message', e => {
            if (e.origin === platform && e.source === frames[0]) messages.push(e.data)
        })
    }, {platform,legacy})
    async function open(origin: string) {
        await page.goto(origin)
        await page.evaluate(async platform => {
            for (const src of [platform + '/account-bridge.html',location.origin + '/sibling']) {
                const frame = document.createElement('iframe')
                frame.src = src
                await new Promise(resolve => { frame.onload = resolve; document.body.append(frame) })
            }
        }, platform)
    }
    const post = (message: unknown) => page.evaluate(({message,platform}) =>
        frames[0].postMessage(message,platform), {message,platform})
    async function next() {
        await page.waitForFunction(() => messages.length)
        return page.evaluate(() => messages.shift())
    }
    async function check(message: ReturnType<typeof request>, status: number, data: unknown = null) {
        await post(message)
        assert.deepEqual(await next(),{type:'hoprift.studio.response',requestId:message.requestId,status,data})
    }
    await open('https://foreign.example')
    await post('hoprift.profile')
    await post(request('list'))
    await page.waitForTimeout(100)
    assert.equal(tokenRequests,0)
    assert.equal(calls.length,0)
    await open(studio)
    await post('hoprift.profile')
    assert.deepEqual(await next(),{type:'hoprift.profile',profile,legacy,studioApi:1})
    await page.frames().find(f => f.url().endsWith('/sibling'))!.evaluate(
        msg => parent.frames[0].postMessage(msg,'*'), request('list'))
    await post({...request('list'),requestId:'bad'})
    await post({...request('list'),type:'wrong'})
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    for (const msg of [request('fetch'), request('create',{project}),
        request('create',{project:{...project,playerMode:'collect'}}),
        request('create',{project:{...project,playerMode:'singleplayer',maxPlayers:2}}), request('island',{id:'demo',hash:'../other'}),
        request('island',{id:'demo',hash:'a'.repeat(64),url:'/api/me'}), request('get',{id:'..'}), request('list',{url:'/api/me'}),
        request('create',{project:{...project,definition:cyclic}}),
        request('create',{project:{...project,chat:[{}]}}),
        {...request('list'),method:'POST',headers:{}}, request('restore',{id:'a',baseVersion:0,version:1}),
        request('update',{id:'other',baseVersion:1,project}), request('create',{project:{...project,definition:[]}})])
        await check(msg,400)
    assert.equal(calls.length,0)

    const {id} = project
    const base = {id,baseVersion:1}
    const saved = {...project,version:1}
    const item = root + '/' + id
    for (const [action,payload,method,path,body,data] of [
        ['list',{},'GET',root,null,{projects:[saved]}],
        ...(['singleplayer','multiplayer'] as const).map(playerMode => {
            const draft = {...project,playerMode,...(playerMode === 'singleplayer' ? {maxPlayers:1} : {})}
            return ['create',{project:draft},'POST',root,{project:draft},{project:{...draft,version:1}}] as const
        }),
        ['island',{id,hash:'a'.repeat(64)},'GET',item+'/islands/'+'a'.repeat(64),null,{files:{'world.json':'e30='}}],
        ['get',{id},'GET',item,null,{project:saved}],
        ['update',{...base,project:saved},'PUT',item,{baseVersion:1,project:saved},{project:saved}],
        ['duplicate',{...base,newId:'copy'},'POST',item+'/duplicate',{baseVersion:1,newId:'copy'},{project:saved}],
        ['versions',{id},'GET',item+'/versions',null,{versions:[{version:1,saved:123,project:saved}]}],
        ['restore',{...base,version:1},'POST',item+'/restore',{baseVersion:1,version:1},{project:saved}],
        ['delete',base,'DELETE',item,null,{ok:true}],
    ] as const) {
        const msg = request(action,payload)
        respond = route => route.fulfill({json:{...data,token:'private'}})
        await check(msg,200,data)
        assert.deepEqual(calls.shift(),[method,method === 'DELETE'
            ? path+'?baseVersion=1&requestId='+msg.requestId : path,body && {...body,requestId:msg.requestId}])
    }
    for (const status of [409,404,401,0]) {
        respond = route => status ? route.fulfill({status,json:{secret:true}}) : route.abort()
        await check(request('update',{...base,project}),status)
        if (status === 401) {
            await check(request('list'),401)
            await post('hoprift.profile')
            assert.deepEqual(await next(),{type:'hoprift.profile',profile,legacy,studioApi:1})
        }
    }
    async function hold() {
        const pending = Promise.withResolvers<Route>()
        respond = route => { pending.resolve(route) }
        const msg = request('get',{id})
        await post(msg)
        return {route:await pending.promise,msg}
    }
    const first = await hold()
    respond = route => route.fulfill({json:{projects:[]}})
    await check(request('list'),200,{projects:[]})
    await first.route.fulfill({json:{project:saved}})
    assert.deepEqual(await next(),{type:'hoprift.studio.response',requestId:first.msg.requestId,
        status:200,data:{project:saved}})

    for (const account of [{...profile,code:'B'},null]) {
        const pending = await hold()
        user = account
        await page.frames()[1].evaluate(() => new BroadcastChannel('hoprift.account').postMessage('sync'))
        assert.deepEqual(await next(),{type:'hoprift.profile',studioApi:1,profile:user,...(user && {legacy:null})})
        await pending.route.fulfill({json:{project:saved}})
        respond = route => route.fulfill({json:{projects:[]}})
        if (user) await check(request('list'),200,{projects:[]})
        else await check(request('list'),401)
    }
    assert.deepEqual(errors,[])
    assert.deepEqual(await page.evaluate(() => messages),[])

    // Optional checkout integration. Bundle the sibling sources in memory only.
    if (process.env.HOPRIFT_TEST_STUDIO) {
        const bundle = await build({configFile:false, publicDir:false, logLevel:'error',
            plugins:[{name:'studio-test-entry', transform(code,id) {
                if (id.endsWith('/Studio/store.ts')) return code + "\nexport {watchProfile} from './session'"
            }}],
            build:{write:false,lib:{entry:'../Studio/store.ts',name:'Studio',formats:['iife']}}})
        assert(Array.isArray(bundle))
        const client = bundle[0].output[0]
        assert(client.type === 'chunk')
        user = profile
        respond = route => route.fulfill({json:{project:saved}})
        await page.goto(studio)
        await page.addScriptTag({content:client.code})
        const imported = await page.evaluate(async () => {
            const user = await new Promise<StudioUser>(resolve => Studio.watchProfile(resolve))
            const store = new Studio.Store(user.code,user.studioApi === 1)
            const local = store.candidates([])
            await store.importLocal(local)
            return {local,remaining:store.candidates([])}
        })
        assert.deepEqual(imported,{local:[project],remaining:[]})
        assert.deepEqual(calls.at(-1)!.slice(0,2),['POST',root])
        assert.deepEqual(calls.at(-1)![2]!.project,project)
        assert.deepEqual(errors,[])
    }
})

type StudioUser = { code: string, studioApi: number }
declare global {
    var messages: unknown[]
    const Studio: {
        watchProfile(callback: (profile: StudioUser) => void): void
        Store: new (code: string, enabled: boolean) => {
            candidates(projects: typeof project[]): typeof project[]
            importLocal(projects: typeof project[]): Promise<void>
        }
    }
}
