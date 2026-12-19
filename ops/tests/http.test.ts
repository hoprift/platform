import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { fixtures } from '../server/fixtures.ts'
import { openStore } from '../server/store.ts'
import { consoleServer } from '../server/http.ts'

test('connected HTTP serves built assets and only the authenticated live API', async (t) => {
    const db = openStore(':memory:', 'staging')
    let staff = false
    const server = consoleServer(
        resolve('dist'),
        db,
        'https://ops.example.test',
        async () => (staff ? { actor: 'ops1', role: 'admin' } : null),
        randomUUID(),
        randomUUID(),
    )
    t.after(() => {
        server.close()
        db.close()
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address !== 'string')
    const origin = 'http://127.0.0.1:' + address.port
    const html = await (await fetch(origin)).text()
    const files = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)]
    assert(files.length >= 3)
    for (const [, file] of files) assert.equal((await fetch(origin + file)).status, 200)
    for (const path of ['/server/store.ts', '/assets/%2e%2e%2fserver%2fapi.ts', '/ops.sqlite', '/api/ops-mock'])
        assert.equal((await fetch(origin + path)).status, 404)
    assert.equal((await fetch(origin + '/api/ops')).status, 401)
    staff = true
    const snapshot = await (await fetch(origin + '/api/ops')).json()
    assert.equal(snapshot.environment, 'staging')
    assert.deepEqual(snapshot.games, [])
})

test('generation detail retention covers operation copies and late retries', (t) => {
    const db = openStore(':memory:', 'staging')
    t.after(() => db.close())
    const run = fixtures(Date.now()).generations[0]
    const day = 86_400_000
    const later = run.at + 8 * day
    const batch = { generations: [run] }
    assert.throws(() => db.ingest({ generations: [{ ...run, request: { ...run.request, project: {} } }] }, run.at))
    db.ingest(batch, run.at)
    assert.deepEqual(db.load(run.at).generations[0], run)
    function checkExpired(now: number) {
        const saved = db.load(now).generations[0]
        assert(saved.detailsExpired && !saved.request && !saved.prompt && !saved.response)
        assert(saved.operations.every((op) => !op.input && !op.output))
        assert.equal(saved.operations[0].inputTokens, run.operations[0].inputTokens)
    }
    checkExpired(later)
    db.expire(later)
    checkExpired(run.at)
    db.ingest(batch, later)
    checkExpired(run.at)
    db.expire(run.at + 31 * day)
    assert.deepEqual(db.load(run.at).generations, [])
})
