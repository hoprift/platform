import type { Page } from 'playwright-core'
import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const home='http://127.0.0.1:5189'
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
const pages: Page[] = []
const errors: string[] = []
async function login(name: string){
    const page=await browser.newPage({viewport:{width:960,height:680},deviceScaleFactor:0.6})
    pages.push(page)
    page.setDefaultTimeout(45000)
    page.on('pageerror',e=>{errors.push(e.message);console.log(name,e.message.slice(0,160))})
    page.on('response',r=>{if(r.status()>=400 && r.url().includes('/api/'))console.log(name,r.url().split('?')[0],r.status())})
    async function auth(path: string, data?: object){
        const request=()=>page.request.fetch(home+'/api/auth/'+path,{method:data?'POST':'GET',headers:{origin:home},data})
        let response=await request()
        if(response.status()===429){
            await new Promise(resolve=>setTimeout(resolve,(Number(response.headers()['retry-after'])||60)*1000+1500))
            response=await request()
        }
        assert.ok(response.ok(),path+' '+response.status())
        return response.json()
    }
    await auth('sign-up/email',{name,email:randomUUID()+'@example.com',password:randomUUID()})
    const {token}=await auth('token')
    return {page,async party(data?: object){
        const r=await page.request.fetch(home+'/api/party',{headers:{authorization:'Bearer '+token},method:data?'POST':'GET',data})
        assert.ok(r.ok(),'Party '+r.status())
        return (await r.json()).party
    }}
}
const menu=(p: Page)=>p.frameLocator('#hoprift-social')
async function check(game: string, port: number){
    await Promise.all(pages.map(async p=>{
        await p.waitForURL('http://127.0.0.1:'+port+'/**',{waitUntil:'domcontentloaded'})
        const roster=p.locator(game==='apex'?'#roster':'#party-players')
        for(const name of pages.length===3?['Alpha','Bravo','Charlie']:['Alpha','Bravo'])
            await roster.filter({hasText:name}).waitFor({state:'attached',timeout:85000})
        console.log(game,'roster complete')
        const bounds=await p.locator('#hoprift-social').boundingBox()
        assert.ok(bounds)
        assert.ok(Math.abs(bounds.x+bounds.width-956)<2 && Math.abs(bounds.y+bounds.height-676)<2)
        await menu(p).locator('.social-trigger').click({timeout:15000})
        assert.equal(await p.locator(game==='apex'?'#partyOpen':'#party').count(),0)
        await menu(p).locator('#panel-party').waitFor()
        assert.equal(await menu(p).locator('[name=message],select[aria-label=Game]').count(),0)
        await menu(p).getByRole('tab',{name:'Friends'}).click()
        await menu(p).getByRole('textbox',{name:'Player search'}).waitFor()
        await menu(p).getByRole('tab',{name:'Party'}).click()
    }))
    for(const p of pages) assert.doesNotMatch(p.url(),/[?&]party=|#invite=/)
    console.log(game,pages.length,'players in same room, social tabs available')
}
try {
    const a=await login('Alpha'),b=await login('Bravo')
    const c=process.argv.includes('--three') ? await login('Charlie') : null
    await a.party({action:'create'})
    const {id:party}=await a.party()
    await b.party({action:'join',party})
    if(c)await c.party({action:'join',party})
    await a.party({action:'game',party,value:'apex'})
    await Promise.all(pages.map(async p=>{await p.goto(home);await p.click('.social-trigger');await p.getByText('Your party '+pages.length+'/6').waitFor()}))
    const match=process.argv.includes('--match')
    const switching=process.argv.includes('--switch')
    async function verifyParty(game:string){
        for(const user of [a,b,...(c?[c]:[])]){
            const group=await user.party()
            assert.equal(group.id,party)
            assert.equal(group.members.length,pages.length)
            assert.equal(group.game,game)
        }
        console.log('Same party, all accounts:',game)
    }
    if(switching&&!match)await b.page.route('**/party-ticket',route=>route.abort(),{times:1})
    await a.page.getByRole('button',{name:'Play together',exact:true}).click()
    if(switching&&!match){
        await a.page.waitForURL('http://127.0.0.1:5192/**')
        await menu(a.page).locator('.social-trigger').click()
        await menu(a.page).getByText('Join failed',{exact:true}).waitFor()
        await menu(a.page).getByText('Join failed',{exact:true}).waitFor({state:'hidden'})
        await menu(a.page).getByRole('button',{name:'Close social'}).click()
    }
    await check('apex',5192)
    if(match){
        await verifyParty('apex')
        await menu(a.page).getByText('Switch party to Riptide').click()
    }else if(switching){
        const {launch}=await a.party()
        await b.page.route('**/hoprift/progress',route=>route.abort())
        await b.page.evaluate(()=>window.hopriftStorage.setItem('apex-test','offline'))
        assert.equal(await b.page.evaluate(()=>window.hopriftStorage.flush()),false)
        await b.page.unroute('**/hoprift/progress')
        await b.page.reload({waitUntil:'domcontentloaded'})
        await b.page.waitForFunction(()=>window.hopriftStorage?.getItem('apex-test')==='offline')
        await b.page.waitForFunction(async()=> (await window.hopriftGame.progress()).state['apex-test']==='offline')
        await b.page.locator('#roster').filter({hasText:'Alpha'}).waitFor({state:'attached',timeout:85000})
        assert.equal((await a.party()).launch,launch)
        await menu(a.page).getByText('Switch party to Riptide').click()
    }else{
        await menu(a.page).getByText('Return party to lobby').click()
        await Promise.all(pages.map(p=>p.waitForURL(home+'/games')))
        await a.page.click('.social-trigger')
        await a.page.locator('.group-card label select').selectOption('riptide')
        await a.page.getByRole('button',{name:'Play together',exact:true}).click()
    }
    await check('riptide',5193)
    if(match)await verifyParty('riptide')
    if(switching&&!match){
        await b.page.reload({waitUntil:'domcontentloaded'})
        await b.page.locator('#party-players').filter({hasText:'Alpha'}).waitFor({state:'attached'})
        await menu(b.page).locator('.social-trigger').click()
        await menu(b.page).locator('#panel-party').waitFor()
    }
    if(c)assert.equal(await a.page.locator('#party-mode').textContent(),'FFA')
    await Promise.all(pages.map(async p=>{
        await menu(p).getByRole('button',{name:'Close social'}).click()
        await p.click('#party-ready')
    }))
    await a.page.click('#party-start')
    await Promise.all(pages.map(async p=>{
        await p.waitForSelector('#duel-hud:not([hidden])',{state:'attached'})
        await p.waitForSelector('body:is([data-game-state="playing"],[data-game-state="paused"])',{state:'attached'})
        if(match){
            await p.waitForSelector('#duel-result[hidden]',{state:'attached'})
            console.log('Riptide live',await p.locator('#duel-hp').textContent())
            await p.keyboard.down('w')
            await p.waitForTimeout(1000)
            await p.keyboard.up('w')
        }
        if(await p.locator('body[data-game-state="playing"]').count())await p.keyboard.press('Escape')
        await p.waitForSelector('body[data-game-state="paused"]',{state:'attached'})
        await p.keyboard.press('F4')
        await menu(p).locator('#panel-party').waitFor()
    }))
    console.log('F4 in Riptide pause menu OK')
    if(match){
        await menu(a.page).getByText('Switch party to Apex Rush').click()
        await check('apex',5192)
        await verifyParty('apex')
        await Promise.all(pages.map(async p=>{
            await menu(p).getByRole('button',{name:'Close social'}).click()
            await p.click('#partyReady')
        }))
        await a.page.click('#partyStart')
        await Promise.all(pages.map(async p=>{
            await p.waitForFunction(()=>window.kernParty.status().mode==='race')
            await p.keyboard.down('w')
            await p.waitForFunction(()=>{
                const {lastTick,ack,distance}=window.kernParty.status()
                return lastTick>=240&&ack>0&&distance>1
            })
            await p.keyboard.up('w')
            console.log('Apex live',await p.evaluate(()=>{
                const {lastTick,ack,distance}=window.kernParty.status()
                return {lastTick,ack,distance}
            }))
        }))
        await verifyParty('apex')
        await a.page.keyboard.press('Escape')
        await a.page.locator('#party[open] #partyResume').waitFor({timeout:10000})
        await a.page.keyboard.press('F4')
        await menu(a.page).locator('#panel-party').waitFor()
    }
    await menu(a.page).getByText('Return party to lobby').click()
    await Promise.all(pages.map(p=>p.waitForURL(home+'/games')))
    assert.equal((await a.party()).members.length,pages.length)
    console.log('Group returned to lobby')
    await b.party({action:'leave',party})
    if(c)await c.party({action:'leave',party})
    await a.party({action:'leave',party})
    assert.deepEqual(errors,[])
} catch(e) {
    for(const p of pages) console.log(p.url().split('?')[0],await p.locator('#partyStatus,#party-status,#party-note,#roomCode,#roster,#party-players').allTextContents(),await menu(p).locator('body').allTextContents().catch(()=>[]))
    throw e
} finally {await browser.close()}
