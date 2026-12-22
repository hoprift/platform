import type { Page } from 'playwright-core'
import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:5189'
const browser = await chromium.launch({channel:'msedge'})
const errors: string[] = []
async function player(name: string, width: number) {
    const page = await browser.newPage({viewport:{width,height:820}})
    page.setDefaultTimeout(24000)
    page.on('pageerror', e => errors.push(e.message))
    const res = await page.request.post(origin+'/api/auth/sign-up/email', {
        headers:{origin}, data:{name,email:randomUUID()+'@example.com',password:randomUUID()}
    })
    assert.ok(res.ok(), 'Signup '+res.status())
    await page.goto(origin)
    await page.click('.social-trigger')
    await page.waitForSelector('.social-panel button:enabled:text-is("Create party")')
    return page
}
async function request(page: Page, body?: object, status=200) {
    const {token}=await (await page.request.get(origin+'/api/auth/token')).json()
    const res=await page.request.fetch(origin+'/api/party',{
        method:body?'POST':'GET',headers:{authorization:'Bearer '+token},data:body
    })
    assert.equal(res.status(),status)
    if (status===200) return res.json()
}
const click=(page: Page, text: string)=>page.locator('.social-panel').getByRole('button',{name:text,exact:true}).click()
try {
    const name='Sam'+randomUUID().slice(0,7)
    const a=await player('Alex',1360)
    const b=await player(name,375)
    await a.fill('.social-panel [name=q]',name.toLowerCase())
    await click(a,'Search')
    await click(a,'Add friend')
    await click(b,'Accept')
    const tab=(page: Page, name: string)=>page.getByRole('tab',{name,exact:true})
    assert.equal(await tab(a,'Party').count(),0)
    await click(a,'Create party')
    await a.locator('#panel-party').waitFor()
    await tab(a,'Friends').click()
    await click(a,'Invite')
    await click(b,'Join')
    await b.locator('#panel-party').waitFor()
    await a.locator('.party-stack i').nth(1).waitFor()
    assert.equal(await tab(a,'Friends').getAttribute('aria-selected'),'true')
    await tab(a,'Party').click()
    assert.equal(await a.locator('[name=message]').count(),0)
    await a.selectOption('.group-card label select','apex')
    assert.equal(await a.locator('[name=room]').count(),0)
    await a.selectOption('.group-card label select','riptide')
    await b.getByText(/Launch Riptide/).waitFor()
    const {party}=await request(a)
    assert.equal(party.room,null)
    assert.equal(party.messages.length,0)
    assert.equal(party.members.length,2)
    await request(b,{party:party.id,action:'game',value:'apex'},403)
    await request(b,{party:party.id,action:'kick',value:party.leader},403)
    await a.selectOption('.group-card .social-row select','transfer')
    await click(a,'Confirm')
    await b.selectOption('.group-card .social-row select','transfer')
    await click(b,'Confirm')
    await a.locator('.group-card label select').waitFor()
    assert.equal(await b.locator('.social-panel').evaluate(e=>e.scrollWidth<=e.clientWidth),true)
    await click(a,'Leave')
    await b.locator('.group-card label select').waitFor()
    await request(a,{party:party.id,action:'chat',value:'outside'},403)
    assert.equal((await request(a)).party,null)
    await a.goto(origin+'/?group='+party.id)
    await click(a,'Join')
    await a.locator('#panel-party').waitFor()
    assert.equal((await request(a)).party.messages.length,0)
    assert.equal(await a.evaluate(()=>location.search),'')
    await click(a,'Leave')
    await a.locator('.social-panel').getByText('Create party').waitFor()
    assert.equal(await b.locator('[name=room]').count(),0)
    await click(b,'Leave')
    await b.locator('.social-panel').getByText('Create party').waitFor()
    await request(a,{party:party.id,action:'join'},404)
    await request(a,{action:'create'})
    const id=(await request(a)).party.id
    await request(b,{action:'join',party:id})
    await a.selectOption('.group-card .social-row select','block')
    await click(a,'Confirm')
    await tab(a,'Friends').click()
    await a.getByText('Blocked players').waitFor()
    await request(b,{action:'join',party:id},403)
    await click(a,'Unblock')
    await a.getByText('Blocked players').waitFor({state:'hidden'})
    await request(b,{action:'join',party:id},403)
    await tab(a,'Party').click()
    await click(a,'Leave')
    await a.locator('#panel-friends').waitFor()
    assert.equal(await tab(a,'Party').count(),0)
    assert.deepEqual(errors,[])
    console.log('Social UI and API OK')
} finally { await browser.close() }
