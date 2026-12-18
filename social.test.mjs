import { chromium } from 'playwright-core'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

const origin = 'http://127.0.0.1:5189'
const browser = await chromium.launch({channel:'msedge'})
const errors = []
async function player(name, width) {
    const page = await browser.newPage({viewport:{width,height:820}})
    page.setDefaultTimeout(12000)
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
async function request(page, body, status=200) {
    const {token}=await (await page.request.get(origin+'/api/auth/token')).json()
    const res=await page.request.fetch(origin+'/api/party',{
        method:body?'POST':'GET',headers:{authorization:'Bearer '+token},data:body
    })
    assert.equal(res.status(),status)
    if (status===200) return res.json()
}
const click=(page,text)=>page.locator('.social-panel').getByRole('button',{name:text,exact:true}).click()
try {
    const name='Sam'+randomUUID().slice(0,7)
    const a=await player('Alex',1360)
    const b=await player(name,375)
    await a.fill('.social-panel [name=q]',name.toLowerCase())
    await click(a,'Search')
    await click(a,'Add friend')
    await click(b,'Accept')
    await click(a,'Create party')
    await click(a,'Invite')
    await click(b,'Join')
    await b.fill('[name=message]','Ready to race?')
    await click(b,'Send')
    await a.getByText('Ready to race?', {exact:false}).waitFor()
    await a.selectOption('.group-card select','apex')
    await a.fill('[name=room]','https://racing.ahsmus.com/?party=FA1234#invite='+'a'.repeat(48))
    await click(a,'Share room')
    await b.getByText(/Open room FA1234/).waitFor()
    await a.selectOption('.group-card select','riptide')
    await b.getByText(/Launch Riptide/).waitFor()
    const {party}=await request(a)
    assert.equal(party.room,null)
    assert.equal(party.messages.length,1)
    assert.equal(party.members.length,2)
    await request(b,{party:party.id,action:'game',value:'apex'},403)
    assert.equal(await b.locator('.social-panel').evaluate(e=>e.scrollWidth<=e.clientWidth),true)
    await click(a,'Leave')
    await b.locator('.group-card select').waitFor()
    await request(a,{party:party.id,action:'chat',value:'outside'},403)
    assert.equal((await request(a)).party,null)
    await a.goto(origin+'/?group='+party.id)
    await click(a,'Join')
    await a.getByText('Only your party can see this chat.').waitFor()
    assert.equal((await request(a)).party.messages.length,0)
    assert.equal(await a.evaluate(()=>location.search),'')
    await click(a,'Leave')
    await a.getByText('Create party').waitFor()
    await b.fill('[name=room]','ABC123')
    await click(b,'Share room')
    await b.getByText(/Open room ABC123/).waitFor()
    await click(b,'Leave')
    await b.getByText('Create party').waitFor()
    await request(a,{party:party.id,action:'join'},404)
    assert.deepEqual(errors,[])
    console.log('Social UI and API OK')
} finally { await browser.close() }
