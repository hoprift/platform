import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { streamLogs } from '../server/stream.ts'

test('log stream skips unchanged windows and stops before disclosing a different identity', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const log = { at: 123, level: 'info', traceId: 't', service: 'Kern', message: 'done' } as const
    const initial = { actor: 'Sam', role: 'viewer', environment: 'staging', logs: [log], players: ['private'] } as const
    let reads = 0
    const server = createServer((req, res) => {
        streamLogs(req, res, async () => {
            reads++
            if (reads > 4) return null
            if (reads === 4) return { ...initial, role: 'admin', logs: [{ ...log, details: 'restricted' }] }
            return { ...initial, logs: reads === 3 ? [] : [log] }
        })
    })
    t.after(() => server.close())
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address !== 'string')
    const url = 'http://127.0.0.1:' + address.port
    const response = await fetch(url)
    assert.match(response.headers.get('content-type')!, /^text\/event-stream/)
    for (let i = 0; i < 3; i++) {
        t.mock.timers.tick(1000)
        await setImmediate()
    }
    const body = await response.text()
    assert.doesNotMatch(body, /private|restricted|admin/)
    assert.match(body, /event: expired/)
    const windows = Array.from(body.matchAll(/^data: (.+)$/gm), (match) => JSON.parse(match[1]).logs)
    assert.deepEqual(windows, [[log], [], undefined])
    t.mock.timers.tick(60_000)
    assert.equal(reads, 4)
    assert.equal((await fetch(url)).status, 401)
})
