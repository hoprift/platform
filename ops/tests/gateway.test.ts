import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { gateway } from '../server/gateway.ts'
import { openStore } from '../server/store.ts'
import { fixtures } from '../server/fixtures.ts'
import type { Role, Snapshot } from '../contracts.ts'

test('audit history resists edits and replacement while old console reads expire', (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'hoprift-audit-'))
    const file = join(dir, 'ops.sqlite')
    const store = openStore(file, 'staging')
    const db = new DatabaseSync(file)
    t.after(() => {
        db.close()
        store.close()
        rmSync(dir, { recursive: true, force: true })
    })
    const now = Date.now()
    const old = now - 366 * 86_400_000
    const decision = fixtures(old).audit[0]
    db.prepare('INSERT INTO audit VALUES (?,?,?)').run(decision.traceId, decision.at, JSON.stringify(decision))
    const staff = { actor: 'staff-1', role: 'admin' } as const
    store.auditLogRead(staff, 'logs', old)
    store.auditLogRead(staff, 'stream', now)
    assert.throws(() => db.exec("UPDATE audit SET payload='{}'"), /immutable audit/)
    assert.throws(() => db.exec("INSERT OR REPLACE INTO audit SELECT id,at,'{}' FROM audit"), /immutable audit/)
    assert.throws(() => db.exec("REPLACE INTO audit(rowid,id,at,payload) VALUES(1,'other',0,'{}')"), /immutable audit/)
    assert.throws(() => db.prepare('DELETE FROM audit WHERE id=?').run(decision.traceId), /audit retention/)
    assert.throws(() => db.prepare('DELETE FROM audit WHERE at=?').run(now), /audit retention/)
    store.expire(now)
    const audit = store.load(now).audit
    assert.equal(audit.length, 2)
    assert.equal(audit[0].targetId, 'stream')
    assert.deepEqual(audit[1], decision)
})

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
        origin,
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
test('audit pages retain decisions, traverse tied reads once and recheck staff access', async (t) => {
    const c = await connected(t)
    const now = Date.now()
    const decision = fixtures(now).audit[0]
    const db = new DatabaseSync(c.file)
    db.prepare('INSERT INTO audit VALUES (?,?,?)').run(decision.traceId, decision.at, JSON.stringify(decision))
    db.close()
    c.store.transaction(() => {
        for (let i = 0; i < 1002; ++i) c.store.auditLogRead({ actor: 'staff-' + i, role: 'admin' }, 'logs', now)
    })
    const snapshot = await c.get()
    assert(snapshot.auditCursor)
    assert(snapshot.audit.some((entry) => entry.traceId === decision.traceId))
    const recent = snapshot.audit.filter((entry) => entry.targetId === 'logs')
    assert.equal(recent.length, 500)
    const page = (cursor: number) => fetch(c.url + '/audit?before=' + cursor)
    assert.equal((await page(0)).status, 400)
    c.login('viewer')
    assert.equal((await c.get()).auditCursor, undefined)
    assert.equal((await page(snapshot.auditCursor)).status, 403)
    c.login(null)
    assert.equal((await page(snapshot.auditCursor)).status, 401)
    c.login('moderator')
    const older: Snapshot = await (await page(snapshot.auditCursor)).json()
    assert.equal(older.actor, 'staff-1')
    assert.equal(older.environment, 'staging')
    assert.equal(older.role, 'moderator')
    assert(older.auditCursor)
    const oldest: Snapshot = await (await page(older.auditCursor)).json()
    assert.equal(oldest.auditCursor, undefined)
    assert.deepEqual(
        [...recent, ...older.audit, ...oldest.audit].map((entry) => entry.actor),
        Array.from({ length: 1002 }, (_, i) => 'staff-' + (1001 - i)),
    )
    assert.equal(c.store.load(Date.now()).audit.filter((entry) => entry.targetId === 'audit').length, 2)
})

test('connected mode starts empty, restricts ingestion and removes credentials before storage', async (t) => {
    const c = await connected(t)
    const data = await c.get()
    assert.equal(data.environment, 'staging')
    for (const key of ['games', 'players', 'servers', 'reports', 'history', 'logs', 'generations'] as const)
        assert.deepEqual(data[key], [], key)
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

test('connected snapshots recheck the staff role and scope the same stored records on each read', async (t) => {
    const c = await connected(t)
    const fixture = fixtures(Date.now())
    const { revision: _, restrictions: __, status: ___, ...player } = fixture.players[0]
    const run = fixture.generations[0]
    assert(player.email && run.prompt)
    assert.equal((await c.post('/ingest', { players: [player], generations: [run] })).status, 202)
    for (const role of ['admin', 'moderator', 'viewer'] as const) {
        c.login(role)
        const response = await fetch(c.url + '/?role=admin', { headers: { 'x-role': 'admin' } })
        const snapshot: Snapshot = await response.json()
        assert.equal(snapshot.role, role)
        assert.equal(snapshot.actor, 'staff-1')
        if (role === 'viewer') {
            assert.deepEqual(snapshot.players, [])
            assert.deepEqual(snapshot.generations, [])
            assert.deepEqual(snapshot.audit, [])
        } else {
            assert.equal(snapshot.players[0].email, role === 'admin' ? player.email : undefined)
            assert.equal(snapshot.generations[0].prompt, role === 'admin' ? run.prompt : undefined)
            assert(snapshot.audit.length)
        }
    }
})

test('unknown staff roles cannot read snapshots, log pages or streams, or submit actions', async (t) => {
    const c = await connected(t)
    c.login('owner' as Role)
    for (const path of ['/?role=admin', '/logs?before=10', '/stream']) {
        const response = await fetch(c.url + path, { headers: { 'x-role': 'admin' } })
        await response.body?.cancel()
        assert.equal(response.status, 401, path)
    }
    assert.equal((await c.post('/actions', { role: 'admin' })).status, 401)
})

test('log access audits each page and stream connection without copying payloads or counting polls', async (t) => {
    const c = await connected(t)
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const log = { at: Date.now(), level: 'info', service: 'Kern', traceId: 'private-trace', message: 'request.done' }
    c.store.ingest({ logs: [log] })
    c.login('moderator')
    assert.equal((await fetch(c.url + '/logs?before=0')).status, 400)
    for (let i = 0; i < 2; i++) {
        const page = await (await fetch(c.url + '/logs?before=100')).json()
        assert.equal(page.logs[0].traceId, log.traceId)
        const stream = await fetch(c.url + '/stream')
        assert.equal(stream.status, 200)
        t.mock.timers.tick(1000)
        await setImmediate()
        c.login(null)
        t.mock.timers.tick(1000)
        assert.match(await stream.text(), /event: expired/)
        c.login('moderator')
    }
    const { audit } = c.store.load(Date.now())
    assert.deepEqual(
        audit.map((entry) => entry.targetId),
        ['stream', 'logs', 'stream', 'logs'],
    )
    assert(audit.every((entry) => entry.actor === 'staff-1' && entry.action === 'read' && entry.success))
    assert.doesNotMatch(JSON.stringify(audit), /private-trace|request\.done/)
})

test('direct writes enforce origin and current staff permissions before persisting changes', async (t) => {
    const c = await connected(t)
    const { revision: _, restrictions: __, status: ___, ...player } = fixtures(Date.now()).players[0]
    c.store.ingest({ players: [player] })
    const {
        players: [target],
        alertRules,
    } = await c.get()
    const forged = { role: 'admin', actor: 'someone-else', reason: 'Reviewed evidence' }
    const ban = { ...forged, targetType: 'player', targetId: target.id, targetRevision: target.revision, action: 'ban' }
    const rules = { ...alertRules, pingMs: alertRules.pingMs + 1 }
    const write = async (path: string, body: object, origin: string | null) =>
        (
            await fetch(c.url + path + '?role=admin', {
                method: path === '/alerts' ? 'PUT' : 'POST',
                headers: { 'content-type': 'application/json', 'x-role': 'admin', ...(origin ? { origin } : {}) },
                body: JSON.stringify(body),
            })
        ).status
    for (const [path, body] of [
        ['/actions', ban],
        ['/alerts', { ...forged, rules }],
    ] as const) {
        c.login('admin')
        for (const origin of [null, 'https://wrong.test']) assert.equal(await write(path, body, origin), 403)
        for (const role of [null, 'viewer', 'moderator'] as const) {
            c.login(role)
            assert.equal(await write(path, body, c.origin), role ? 403 : 401)
        }
    }
    c.login('admin')
    assert.equal(await write('/actions', { ...ban, action: 'configure-alerts' }, c.origin), 400)
    const rejected = c.store.load(Date.now())
    assert.equal(rejected.players[0].revision, target.revision)
    assert.deepEqual(rejected.alertRules, alertRules)
    const attempts = rejected.audit.filter((entry) => entry.action !== 'read')
    assert.equal(attempts.length, 5)
    assert(attempts.every((entry) => !entry.success && entry.actor === 'staff-1'))
    assert.equal(await write('/alerts', { ...forged, rules }, c.origin), 200)
    assert.equal(await write('/actions', ban, c.origin), 200)
    assert.equal(await write('/actions', { ...ban, action: 'restore' }, c.origin), 409)
    const saved = c.store.load(Date.now())
    assert.deepEqual(saved.alertRules, rules)
    assert.equal(saved.players[0].status, 'banned')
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

test('generation details retain useful parameters and results without nested or embedded credentials', async (t) => {
    const c = await connected(t)
    const run = fixtures(Date.now()).generations[0]
    run.prompt = '[Studio] Add basic movement for the player'
    run.operations[0].input = JSON.stringify({
        prompt: run.prompt,
        options: [{ credentials: { key: 'do-not-log' }, max_tokens: 800, apiKey: 'do-not-log' }],
    })
    run.operations[0].output = JSON.stringify({
        meshes: 3,
        notes: [
            'Basic dXNlcjpwYXNz',
            'Bearer do-not-log',
            'https://user:do-not-log@example.test',
            'private_key=abc\ndo-not-log',
        ],
        headers: { Authorization: 'Basic do-not-log', 'Set-Cookie': 'do-not-log' },
    })
    run.response = JSON.stringify({ result: 'ok', nested: { passwd: 'do-not-log' } })
    assert.equal((await c.post('/ingest', { generations: [run] })).status, 202)
    const [saved] = c.store.load(Date.now()).generations
    assert(!JSON.stringify(saved).includes('do-not-log'))
    assert.deepEqual(JSON.parse(saved.operations[0].input), { prompt: run.prompt, options: [{ max_tokens: 800 }] })
    assert.equal(JSON.parse(saved.operations[0].output).meshes, 3)
    assert(!saved.operations[0].output.includes('dXNlcjpwYXNz'))
    assert.equal(JSON.parse(saved.response!).result, 'ok')
    assert.equal(saved.prompt, run.prompt)
})

test('only successful generations can claim a resulting version', async (t) => {
    const c = await connected(t)
    const run = fixtures(Date.now()).generations[0]
    for (const status of ['failed', 'cancelled']) {
        assert.equal((await c.post('/ingest', { generations: [{ ...run, status, version: 'v1' }] })).status, 400)
    }
    assert.deepEqual((await c.get()).generations, [])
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

test('generation diagnostics distinguish retries, fallback strategies and validation failures', async (t) => {
    const c = await connected(t)
    const [recovered, failed] = fixtures(Date.now()).generations
    const retry = recovered.operations.find((op) => op.retry)!
    assert.equal((await c.post('/ingest', { generations: [recovered, failed] })).status, 202)
    const ops = (await c.get()).generations.flatMap((run) => run.operations)
    assert.deepEqual(ops.find((op) => op.retry)?.fallback, { strategy: 'secondary_provider', reason: 'ASSET_TIMEOUT' })
    assert.equal(ops.find((op) => op.error?.category === 'timeout')?.error?.code, 'ASSET_TIMEOUT')
    assert.equal(ops.find((op) => op.error?.category === 'validation')?.error?.code, 'SPAWN_INTERSECTS_TERRAIN')
    retry.fallback = { strategy: 'cache', reason: 'token=private' }
    assert.equal((await c.post('/ingest', { generations: [recovered] })).status, 400)
})

test('scoped reads distinguish game and player records that share an ID', async (t) => {
    const c = await connected(t)
    const { revision: _, restrictions: __, status: ___, ...player } = fixtures(Date.now()).players[0]
    const game = { id: player.id, name: 'Shared ID', creatorId: player.id, deployments: [], status: 'published' }
    const report = {
        id: 'rep-game',
        targetType: 'game',
        targetId: game.id,
        reason: 'Spam',
        evidence: 'Repeated posts',
        at: Date.now(),
    }
    c.store.ingest({ players: [player], games: [game], reports: [report] })
    const snapshot = await c.get()
    for (const [targetType, target] of [
        ['game', snapshot.games[0]],
        ['player', snapshot.players[0]],
    ] as const) {
        const response = await c.post('/actions', {
            targetType,
            targetId: target.id,
            targetRevision: target.revision,
            action: 'note',
            reason: 'Reviewed ' + targetType,
        })
        assert.equal(response.status, 200)
    }
    for (const scope of ['games/' + game.id, 'reports/' + report.id, 'players/' + player.id]) {
        const response = await fetch(c.url, { headers: { 'X-Ops-Scope': scope, 'X-Ops-View': randomUUID() } })
        const data: Snapshot = await response.json()
        const profile = scope.startsWith('players/')
        assert.deepEqual(
            data.audit.map((entry) => entry.reason),
            [profile ? 'Reviewed player' : 'Reviewed game'],
        )
        assert.equal(data.players[0].email, profile ? player.email : undefined)
        assert.deepEqual(data.players[0].friends, profile ? player.friends : [])
    }
})

test('incomplete or malformed view headers never request a bulk snapshot', async (t) => {
    const c = await connected(t)
    const run = fixtures(Date.now()).generations[0]
    c.store.ingest({ generations: [run] })
    const view = { 'X-Ops-View': randomUUID() }
    for (const headers of [
        view,
        { 'X-Ops-Scope': 'history' },
        { ...view, 'X-Ops-Scope': 'traces/%' },
        { ...view, 'X-Ops-Scope': 'unknown' },
    ]) {
        const data: Snapshot = await (await fetch(c.url, { headers })).json()
        assert.equal(data.generations[0].prompt, undefined)
        assert.deepEqual(data.audit, [])
    }
    assert.equal((await c.get()).generations[0].prompt, run.prompt)
})
