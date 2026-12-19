import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gateway } from '../server/gateway.ts'
import { openStore } from '../server/store.ts'
import { fixtures } from '../server/fixtures.ts'
import type { Role, Snapshot } from '../contracts.ts'

async function connected(t: TestContext) {
    const dir = mkdtempSync(join(tmpdir(), 'hoprift-'))
    const file = join(dir, 'ops.sqlite')
    const store = openStore(file, 'staging')
    const token = randomUUID()
    const policyToken = randomUUID()
    const origin = 'https://ops.example.test'
    let role: Role | null = 'admin'
    const server = createServer(
        gateway(store, origin, async () => (role ? { role, actor: 'staff-1' } : null), token, Date.now, policyToken),
    )
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const addr = server.address()
    assert(addr && typeof addr !== 'string')
    const url = 'http://127.0.0.1:' + addr.port
    t.after(() => {
        server.close()
        store.close()
        rmSync(dir, { recursive: true, force: true })
    })
    return {
        store,
        file,
        login(next: Role | null) {
            role = next
        },
        get: async (): Promise<Snapshot> => (await fetch(url)).json(),
        url,
        policy: (id: string, service = true) =>
            fetch(url + '/policy?playerId=' + encodeURIComponent(id), {
                headers: { authorization: 'Bearer ' + (service ? policyToken : token) },
            }),
        post: (path: string, body: object, authorized = true) =>
            fetch(url + path, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    ...(path === '/ingest'
                        ? { authorization: 'Bearer ' + (authorized ? token : 'denied') }
                        : { origin: authorized ? origin : 'https://wrong.test' }),
                },
                body: JSON.stringify(body),
            }),
    }
}
test('connected mode starts empty, restricts ingestion and removes credentials before storage', async (t) => {
    const c = await connected(t)
    const data = await c.get()
    assert.equal(data.environment, 'staging')
    assert.deepEqual(data.players, [])
    assert.deepEqual(data.servers, [])
    const entry = {
        at: Date.now(),
        level: 'error',
        service: 'Forma',
        traceId: 't1',
        message: 'scene.build',
        details: 'TypeError\n token=do-not-log',
        playerId: 'p1',
        sessionId: 's1',
    }
    assert.equal((await c.post('/ingest', { logs: [entry] }, false)).status, 401)
    for (const message of ['GET /?ticket=example', 'prompt: sample', 'failed for player=p_123 session=s_456'])
        assert.equal((await c.post('/ingest', { logs: [{ ...entry, message }] })).status, 400)
    assert.equal((await c.post('/ingest', { logs: [entry], audit: [] })).status, 400)
    assert.equal((await c.post('/ingest', { logs: [entry] })).status, 202)
    assert(!JSON.stringify(c.store.logs()).includes('do-not-log'))
    c.login('viewer')
    const viewer = await c.get()
    assert.equal(viewer.logs.length, 1)
    assert(!viewer.logs[0].playerId && !viewer.logs[0].details && !viewer.logs[0].sessionId)
    c.login(null)
    assert.equal((await fetch(c.url)).status, 401)
})

test('model settings survive ingestion without nested credentials or multiline keys', async (t) => {
    const c = await connected(t)
    const run = fixtures(Date.now()).generations[0]
    run.config = JSON.stringify({ temperature: 0.4, provider: { apiKey: 'do-not-log', max_tokens: 800 } })
    run.operations[0].model = 'Planner'
    run.operations[0].config = 'private_key=-----BEGIN-----\ndo-not-log'
    assert.equal((await c.post('/ingest', { generations: [run] })).status, 202)
    c.login('moderator')
    const [saved] = (await c.get()).generations
    assert.deepEqual(JSON.parse(saved.config), { temperature: 0.4, provider: { max_tokens: 800 } })
    assert.equal(saved.operations[0].model, 'Planner')
    assert.equal(saved.operations[0].config, '[redacted]')
    assert(!JSON.stringify(saved).includes('do-not-log'))
})

test('moderation survives producer updates and reopen without crossing environments', async (t) => {
    const c = await connected(t)
    const fixture = fixtures(Date.now())
    const { revision: _, restrictions: __, status: ___, ...player } = fixture.players[0]
    const batch = { players: [player] }
    assert.equal((await c.post('/ingest', batch)).status, 202)
    const record = (await c.get()).players[0]
    const action = {
        action: 'ban',
        targetType: 'player',
        targetId: record.id,
        targetRevision: record.revision,
        reason: 'Reviewed evidence',
    }
    assert.equal((await c.post('/actions', action, false)).status, 403)
    assert.equal((await c.post('/actions', action)).status, 200)
    assert.equal((await c.post('/ingest', batch)).status, 202)
    assert.equal((await c.post('/actions', action)).status, 409)
    const reopened = openStore(c.file, 'staging')
    try {
        const { players, audit } = reopened.load(Date.now())
        assert.equal(players[0].status, 'banned')
        assert.deepEqual(
            audit.filter((a) => a.action === 'ban').map((a) => a.success),
            [false, true],
        )
        assert.throws(() => openStore(c.file, 'production'), /separate/)
    } finally {
        reopened.close()
    }
})

test('older log pages preserve viewer redaction and do not skip equal timestamps', async (t) => {
    const c = await connected(t)
    const at = Date.now()
    const logs = Array.from({ length: 1000 }, (_, i) => ({
        at,
        level: 'info',
        service: 'Kern',
        traceId: 't' + i,
        playerId: 'p1',
        message: 'request.done',
    }))
    c.store.ingest({ logs })
    c.store.ingest({ logs: [{ ...logs[0], traceId: 'latest' }] })
    c.login('viewer')
    const snapshot = await c.get()
    assert.equal(snapshot.logs.length, 1000)
    assert(snapshot.logCursor)
    const page = await (await fetch(c.url + '/logs?before=' + snapshot.logCursor)).json()
    assert.deepEqual(
        page.logs.map((log: { traceId: string }) => log.traceId),
        ['t0'],
    )
    assert.equal(page.logs[0].playerId, undefined)
    assert.equal(page.logCursor, undefined)
})

test('internal notes stay in staff audit history without changing player sanctions', async (t) => {
    const c = await connected(t)
    const { revision: _, restrictions: __, status: ___, ...player } = fixtures(Date.now()).players[0]
    c.store.ingest({ players: [player] })
    c.login('moderator')
    const before = (await c.get()).players[0]
    const note = {
        action: 'note',
        targetType: 'player',
        targetId: before.id,
        targetRevision: before.revision,
        reason: 'Follow up with the appeals team',
    }
    assert.equal((await c.post('/actions', note)).status, 200)
    const { audit, ...snapshot } = await c.get()
    const after = snapshot.players[0]
    assert.deepEqual(after, { ...before, revision: after.revision })
    assert(audit.some((a) => a.success && a.action === 'note' && a.targetId === before.id && a.reason === note.reason))
    assert(!JSON.stringify(snapshot).includes(note.reason))
    c.login('viewer')
    assert(!JSON.stringify(await c.get()).includes(note.reason))
    assert.equal((await c.post('/actions', { ...note, targetRevision: after.revision })).status, 403)
})

test('policy exposes decisions without staff notes and expires suspensions without browser traffic', async (t) => {
    const c = await connected(t)
    const { revision: _, restrictions: __, status: ___, ...player } = fixtures(Date.now()).players[0]
    c.store.ingest({ players: [player] })
    assert.equal((await c.policy(player.id, false)).status, 401)
    for (const action of ['warn', 'restrict-creation', 'suspend']) {
        const current = (await c.get()).players[0]
        assert.equal(
            (
                await c.post('/actions', {
                    targetType: 'player',
                    targetId: current.id,
                    targetRevision: current.revision,
                    action,
                    reason: 'Evidence reviewed',
                })
            ).status,
            200,
        )
    }
    const response = await (await c.policy(player.id)).json()
    assert.equal(typeof response.warningAt, 'number')
    assert.deepEqual(response, {
        blocked: true,
        restrictions: ['creation'],
        gameBlocked: false,
        warningAt: response.warningAt,
    })
    assert.equal(c.store.policy(player.id, null, Date.now() + 86_400_000).blocked, false)
})
test('producer clock skew cannot keep a resolved report open', async (t) => {
    const c = await connected(t)
    const { revision: _, restrictions: __, status: ___, ...player } = fixtures(Date.now()).players[0]
    const { status: ____, ...report } = fixtures(Date.now()).reports[0]
    c.store.ingest({
        players: [player],
        reports: [{ ...report, targetType: 'player', targetId: player.id, at: Date.now() + 60000 }],
    })
    const current = (await c.get()).players[0]
    assert.equal(
        (
            await c.post('/actions', {
                targetType: 'player',
                targetId: current.id,
                targetRevision: current.revision,
                action: 'dismiss',
                reportId: report.id,
                reason: 'Appeal accepted',
            })
        ).status,
        200,
    )
    assert.equal((await c.get()).reports[0].status, 'resolved')
})

test('game restore respects catalog removal and the latest underlying Studio state', async (t) => {
    const c = await connected(t)
    const project = { id: 'studio', name: 'Studio', creatorId: 'player', deployments: [] }
    async function ingest(status: string, deployed = false) {
        const deployments = deployed ? [{ version: '1', at: 100 }] : []
        assert.equal((await c.post('/ingest', { games: [{ ...project, status, deployments }] })).status, 202)
    }
    const current = async () => (await c.get()).games[0]
    async function act(action: string, expected = 200) {
        const targetRevision = (await current()).revision
        const result = await c.post('/actions', {
            targetType: 'game',
            targetId: project.id,
            targetRevision,
            action,
            reason: 'Reviewed Studio project',
        })
        assert.equal(result.status, expected)
    }
    await ingest('removed')
    await act('restore', 403)
    assert.equal((await current()).status, 'removed')
    await ingest('draft')
    await act('remove')
    assert.equal((await current()).restoreStatus, 'draft')
    await act('restore')
    assert.equal((await current()).status, 'draft')
    await ingest('published', true)
    await act('disable')
    await ingest('published')
    await act('restore', 403)
    await ingest('draft')
    await act('restore')
    assert.equal((await current()).status, 'draft')
    await ingest('published', true)
    await act('unpublish')
    await act('remove')
    const before = await current()
    await ingest('removed', true)
    const removed = await current()
    assert.notEqual(removed.revision, before.revision)
    assert.equal(removed.restoreStatus, undefined)
    await act('restore', 403)
    assert.equal((await current()).status, 'removed')
})

test('release events survive catalog refreshes and stale content cannot be moderated', async (t) => {
    const c = await connected(t)
    const game = { id: '世界 ? 🎲', name: 'Prototype', creatorId: 'user', status: 'published', deployments: [] }
    const release = { gameId: game.id, version: 'v2', at: 10 }
    c.store.ingest({ deployments: [release] })
    c.store.ingest({ games: [game] })
    const before = (await c.get()).games[0]
    c.store.ingest({ deployments: [release], games: [{ ...game, plays: 20 }] })
    assert.equal((await c.get()).games[0].revision, before.revision)
    c.store.ingest({ games: [{ ...game, versions: [{ version: '3', at: 12 }] }] })
    const current = (await c.get()).games[0]
    assert.deepEqual(current.deployments, [{ version: 'v2', at: 10 }])
    assert.notEqual(current.revision, before.revision)
    assert.equal(
        (
            await c.post('/actions', {
                targetType: 'game',
                targetId: game.id,
                targetRevision: before.revision,
                action: 'disable',
                reason: 'Review',
            })
        ).status,
        409,
    )
})
