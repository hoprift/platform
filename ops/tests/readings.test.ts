import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openStore } from '../server/store.ts'

test('authenticated edge frame readings augment live heartbeats and cannot prolong server life', (t) => {
    const store = openStore(':memory:', 'staging')
    t.after(() => store.close())
    const now = Math.floor(Date.now() / 1000) * 1000
    const base = {
        gameId: 'arena',
        status: 'healthy',
        region: 'eu',
        players: 1,
        matches: 1,
        sessions: 1,
        uptimeSeconds: 180,
    }
    const frame = { serverId: 's1', at: now, fps: 60 }
    store.ingest({ frames: [frame] }, now)
    assert.deepEqual(store.load(now).servers, [])
    store.ingest(
        {
            servers: [
                { ...base, id: 's1' },
                { ...base, id: 's2', fps: 30 },
            ],
        },
        now,
    )
    store.ingest(
        {
            frames: [
                { ...frame, fps: 30 },
                { ...frame, at: now - 1000, fps: 45 },
                { ...frame, at: now - 31000, fps: 1 },
            ],
        },
        now,
    )
    const active = store.load(now).servers
    assert.equal(active.find((s) => s.id === 's1')?.fps, 45)
    assert.equal(active.find((s) => s.id === 's2')?.fps, 30)
    assert.throws(() => store.ingest({ frames: [{ ...frame, fps: 1001 }] }, now))
    assert.throws(() => store.ingest({ frames: [{ ...frame, playerId: 'p1' }] }, now))
    const later = now + 31000
    store.ingest({ frames: [{ ...frame, at: later }] }, later)
    assert.equal(store.load(later).servers.find((s) => s.id === 's1')?.status, 'offline')
    store.ingest({ servers: [{ ...base, id: 's1' }] }, later + 31000)
    assert.equal(store.load(later + 31000).servers.find((s) => s.id === 's1')?.fps, undefined)
})

test('the 14-day log limit applies before cleanup and to late deliveries', (t) => {
    const store = openStore(':memory:', 'staging')
    t.after(() => store.close())
    const now = Date.now()
    const cutoff = now - 14 * 86400000
    const log = { service: 'Studio', traceId: 't1', level: 'info', message: 'project.saved', at: cutoff }
    store.ingest({ logs: [log] }, cutoff)
    store.ingest({ logs: [{ ...log, at: cutoff - 1, traceId: 'expired' }] }, now)
    assert.deepEqual(
        store.logPage(undefined, now).logs.map((l) => l.traceId),
        ['t1'],
    )
    assert.equal(store.load(now + 1).logs.length, 0)
    assert.equal(store.logPage(undefined, now + 1).logs.length, 0)
})
