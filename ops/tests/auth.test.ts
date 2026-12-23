import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, IncomingMessage } from 'node:http'
import { Socket } from 'node:net'
import { staffAuth } from '../server/auth.ts'

const staff = JSON.stringify({ operator: 'moderator' })
test('staff authentication requires a trusted origin and explicit account roles', () => {
    for (const origin of ['http://example.test', 'https://user@example.test', 'https://example.test/path'])
        assert.throws(() => staffAuth(origin, staff))
    for (const roles of ['{}', '[]', '{"operator":"owner"}', '{"":"admin"}'])
        assert.throws(() => staffAuth('https://example.test', roles))
})

test('only a current Hoprift session for an allowlisted account grants a staff role', async (t) => {
    const requests: IncomingMessage[] = []
    let userId = 'operator'
    let expiresAt = new Date(Date.now() + 60_000)
    let redirect = false
    const server = createServer((req, res) => {
        requests.push(req)
        if (redirect && req.url !== '/elsewhere') return res.writeHead(302, { location: '/elsewhere' }).end()
        res.end(
            JSON.stringify({
                user: { id: userId, email: 'operator', role: 'admin' },
                session: { userId, expiresAt },
            }),
        )
    })
    t.after(() => {
        server.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address !== 'string')
    const identify = staffAuth('http://127.0.0.1:' + address.port, staff)
    const read = (cookie: string) => {
        const request = new IncomingMessage(new Socket())
        request.url = '/?role=admin&actor=operator'
        request.headers = { cookie, authorization: 'Bearer spoof', 'x-role': 'admin', 'x-forwarded-for': 'spoof' }
        return identify(request)
    }
    assert.equal(await read('otherhoprift.session_token=x; hoprift.session_data=y'), null)
    assert.equal(await read('hoprift.session_token=x; hoprift.session_token=y'), null)
    assert.equal(requests.length, 0)
    for (const prefix of ['', '__Secure-']) {
        const token = prefix + 'hoprift.session_token=opaque%3D'
        assert.deepEqual(await read('unrelated=x; ' + token + '; other=y'), { actor: 'operator', role: 'moderator' })
        const request = requests.at(-1)!
        assert.equal(request.url, '/api/auth/get-session')
        assert.equal(request.headers.cookie, token)
        for (const name of ['authorization', 'x-role', 'x-forwarded-for'])
            assert.equal(request.headers[name], undefined)
    }
    const token = 'hoprift.session_token=x'
    userId = 'constructor'
    assert.equal(await read(token), null)
    userId = 'operator'
    expiresAt = new Date(0)
    assert.equal(await read(token), null)
    redirect = true
    await assert.rejects(read(token), /unavailable/)
    assert.equal(requests.length, 5)
})
