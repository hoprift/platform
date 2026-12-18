import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
const home='http://127.0.0.1:5189'
const browser=await chromium.launch({channel:'msedge',args:['--enable-unsafe-swiftshader']})
const pages=[]
const errors=[]
async function login(name){
    const page=await browser.newPage({viewport:{width:960,height:680},deviceScaleFactor:0.6})
    pages.push(page)
    page.setDefaultTimeout(45000)
    page.on('pageerror',e=>{errors.push(e.message);console.log(name,e.message.slice(0,160))})
    page.on('response',r=>{if(r.status()>=400 && r.url().includes('/api/'))console.log(name,r.url().split('?')[0],r.status())})
    async function auth(path,data){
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
    return {page,async party(data){
        const r=await page.request.fetch(home+'/api/party',{headers:{authorization:'Bearer '+token},method:data?'POST':'GET',data})
        assert.ok(r.ok(),'Party '+r.status())
        return (await r.json()).party
    }}
}
const menu=p=>p.frameLocator('#hoprift-social')
async function check(game,port){
    await Promise.all(pages.map(async p=>{
        await p.waitForURL('http://127.0.0.1:'+port+'/**',{waitUntil:'domcontentloaded'})
        const roster=p.locator(game==='apex'?'#roster':'#party-players')
        for(const name of pages.length===3?['Alpha','Bravo','Charlie']:['Alpha','Bravo'])
            await roster.filter({hasText:name}).waitFor({state:'attached',timeout:85000})
        console.log(game,'roster complete')
        const bounds=await p.locator('#hoprift-social').boundingBox()
        assert.ok(Math.abs(bounds.x+bounds.width-956)<2 && Math.abs(bounds.y+bounds.height-676)<2)
        await menu(p).locator('.social-trigger').click({timeout:15000})
        if(game==='apex') assert.equal(await p.locator('#partyOpen').count(),0)
        else assert.equal(await p.locator('#party').evaluate(button=>button.hidden),true)
        await menu(p).locator('[name=message]').waitFor()
        await menu(p).locator('summary').click()
        await menu(p).getByText(/played ·/).waitFor()
        await menu(p).locator('summary').click()
    }))
    const codes=pages.map(p=>new URL(p.url()).searchParams.get('party'))
    assert.ok(codes[0]&&codes[0]===codes[1])
    const msg='Connected in '+game
    await menu(pages[1]).locator('[name=message]').fill(msg)
    await menu(pages[1]).getByRole('button',{name:'Send',exact:true}).click()
    await menu(pages[0]).getByText(msg,{exact:false}).waitFor()
    console.log(game,pages.length,'players in same room, chat delivered')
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
    await a.page.getByRole('button',{name:'Play together',exact:true}).click()
    await check('apex',5192)
    await menu(a.page).locator('.group-card label select').selectOption('riptide')
    await menu(a.page).getByRole('button',{name:'Play together',exact:true}).click()
    await check('riptide',5193)
    if(c)assert.equal(await a.page.locator('#party-mode').textContent(),'FFA')
    await menu(a.page).getByText('Connected in apex',{exact:false}).waitFor()
    await Promise.all(pages.map(async p=>{
        await menu(p).getByRole('button',{name:'Close social'}).click()
        await p.click('#party-ready')
    }))
    await a.page.click('#party-start')
    await Promise.all(pages.map(async p=>{
        await p.waitForSelector('#duel-hud:not([hidden])',{state:'attached'})
        await p.keyboard.press('F4')
        await menu(p).locator('[name=message]').waitFor()
    }))
    await menu(a.page).locator('[name=message]').fill('Live chat')
    await menu(a.page).getByRole('button',{name:'Send',exact:true}).click()
    await menu(b.page).getByText('Live chat',{exact:false}).waitFor()
    console.log('F4 and chat during Riptide match OK')
    await menu(a.page).getByText('Return party to lobby').click()
    await Promise.all(pages.map(p=>p.waitForURL(home+'/#games')))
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
