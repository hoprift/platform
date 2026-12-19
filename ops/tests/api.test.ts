import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import test, { type TestContext } from 'node:test'
import { actions, type ModerationRequest, type Role, type Snapshot } from '../contracts.ts'
import { staleTargetMessage } from '../actions.ts'
import { createApi } from '../server/api.ts'
import { fixtures } from '../server/fixtures.ts'
import { generationSchema, logSchema } from '../server/schema.ts'
import { monitor, withoutGenerationDetails } from '../server/telemetry.ts'

async function api(t: TestContext, role: Role = 'admin') {
    let now = Date.UTC(2026, 11, 19, 12)
    const server = createServer(createApi(role, () => now))
    t.after(() => server.close())
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    assert(address && typeof address !== 'string')
    const url = 'http://127.0.0.1:' + address.port
    return {
        advance(ms: number) {
            now += ms
        },
        get: async (): Promise<Snapshot> => (await fetch(url)).json(),
        async post(body: object, status = 200) {
            const response = await fetch(url + '/actions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            })
            assert.equal(response.status, status)
            return response.json()
        },
        url,
    }
}

type Decision = Pick<ModerationRequest, 'targetType' | 'targetId' | 'reason'>
const player: Decision = { targetType: 'player', targetId: 'p-1001', reason: 'Reviewed chat evidence' }
const game: Decision = { targetType: 'game', targetId: 'orbit', reason: 'Asset review' }

function reviewed(snapshot: Snapshot, target: Decision) {
    const records = target.targetType === 'player' ? snapshot.players : snapshot.games
    const record = records.find((item) => item.id === target.targetId)
    assert(record)
    return { ...target, targetRevision: record.revision }
}

test('live server totals, history, logs and trace links agree across updates', async (t) => {
    const client = await api(t)
    const before = await client.get()
    client.advance(5000)
    const data = await client.get()
    assert.equal(data.environment, 'mock')
    assert.notEqual(before.logs[0].traceId, data.logs[0].traceId)
    assert.notEqual(before.servers[0].uptimeSeconds, data.servers[0].uptimeSeconds)
    const current = data.history.at(-1)!
    assert.equal(
        current.players,
        data.servers.reduce((sum, s) => sum + s.players, 0),
    )
    assert.equal(
        current.matches,
        data.servers.reduce((sum, s) => sum + s.matches, 0),
    )
    assert(data.history.length >= 288)
    const empty = monitor([], data.now)(data.now)
    assert.equal(empty.history.at(-1)?.players, 0)
    assert(empty.live.every((log) => log.service === 'Platform'))
    assert(data.generations.some((g) => g.operations.some((op) => op.retry)))
    for (const run of data.generations) {
        const logs = data.logs.filter((l) => l.traceId === run.traceId && l.sessionId === run.sessionId)
        assert.equal(logs.length, run.operations.length)
        assert.equal(run.durationMs, run.operations.at(-1)!.startMs + run.operations.at(-1)!.durationMs)
    }
})

test('the server scopes sensitive fields and ignores forged role and actor fields', async (t) => {
    const viewer = await api(t, 'viewer')
    const summary = await viewer.get()
    for (const rows of [summary.players, summary.reports, summary.audit, summary.generations])
        assert.deepEqual(rows, [])
    assert(summary.logs.every((l) => !l.playerId && !l.sessionId && !l.details))
    assert(!JSON.stringify(summary).includes(player.targetId))
    await viewer.post({ ...player, role: 'admin', action: 'ban' }, 403)

    const mod = await api(t, 'moderator')
    const data = await mod.get()
    assert(data.players.length && data.players.every((p) => !p.email))
    assert(
        data.generations.length &&
            data.generations.every(
                (g) => !g.request && !g.prompt && !g.response && g.operations.every((op) => !op.input && !op.output),
            ),
    )
    await mod.post({ ...reviewed(data, player), role: 'admin', action: 'ban' }, 403)
    await mod.post({ ...reviewed(data, game), action: 'remove' }, 403)
    await mod.post({ ...reviewed(data, player), actor: 'admin', action: 'warn' })
    const after = await mod.get()
    assert.equal(after.audit[0].actor, data.actor)
    assert.equal(after.audit[1].success, false)
    assert.equal(after.audit[1].action, 'remove')
    assert.equal(after.players[0].status, 'active')
})

test('every moderation action requires a reason before changing a target or resolving a report', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    for (const action of actions) {
        const target = ['disable', 'unpublish', 'remove'].includes(action) ? game : player
        const reportId = initial.reports.find((report) => report.targetId === target.targetId)?.id
        const result = await client.post({ ...reviewed(initial, target), action, reportId, reason: undefined }, 400)
        assert.match(result.error, /reason/, action)
    }
    const after = await client.get()
    assert.deepEqual(after.players, initial.players)
    assert.deepEqual(after.games, initial.games)
    assert.deepEqual(after.reports, initial.reports)
})

test('invalid actions leave the target intact and never echo credentials into the audit log', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    const invalidReasons = [
        ' ',
        '\u200b\u2060',
        '\u0000',
        'x'.repeat(301),
        'token=do-not-log',
        'access_token=do-not-log',
        'client_secret: do-not-log',
        'AWS_SECRET_ACCESS_KEY=do-not-log',
        '{"private_key": "do-not-log"}',
        'pwd = do-not-log',
        'fake@example.test',
        { message: 'bad' },
    ]
    for (const reason of invalidReasons) {
        await client.post({ ...reviewed(initial, player), action: 'ban', reason }, 400)
        await client.post({ ...reviewed(initial, player), action: 'note', reason }, 400)
    }
    await client.post({ ...reviewed(initial, player), action: 'disable' }, 403)
    await client.post({ ...reviewed(initial, player), action: 'dismiss' }, 403)
    await client.post({ ...reviewed(initial, player), action: 'do-not-log' }, 400)
    await client.post({ ...reviewed(initial, player), targetId: 'missing', action: 'warn' }, 404)
    const after = await client.get()
    assert.deepEqual(after.players, initial.players)
    assert(!JSON.stringify(after.audit).match(/do-not-log|fake@example/))
    const rejected = invalidReasons.length * 2 + 4
    assert.equal(after.audit.filter((a) => !a.success).length, rejected)
    assert.deepEqual(after.audit.slice(rejected), initial.audit)
    assert.equal((await fetch(client.url + '/audit', { method: 'DELETE' })).status, 404)
    assert.deepEqual((await client.get()).audit, after.audit)
})

test('each report is resolved once, atomically with an action on its own target', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    const { reports } = initial
    const reportId = reports[0].id
    await client.post({ ...reviewed(initial, game), action: 'disable', reportId }, 409)
    await client.post({ ...reviewed(initial, player), action: 'warn', reportId })
    await client.post({ ...reviewed(await client.get(), player), action: 'ban', reportId }, 409)
    await client.post({ ...reviewed(initial, game), action: 'dismiss', reportId: reports[1].id })
    const data = await client.get()
    assert.equal(data.reports[0].status, 'resolved')
    assert.equal(data.reports[1].status, 'resolved')
    assert.equal(data.players[0].status, 'active')
    assert.equal(data.games.find((g) => g.id === game.targetId)?.status, 'published')
    const entry = data.audit.find((a) => a.success && a.action === 'warn')!
    assert(entry.before.includes(reportId) && entry.after.includes('resolved'))
    assert.equal(entry.reason, player.reason)
})

test('individual reversals preserve unrelated sanctions and record their effects', async (t) => {
    const client = await api(t, 'moderator')
    for (const action of ['restrict-creation', 'restrict-publishing', 'suspend', 'restore-creation'])
        await client.post({ ...reviewed(await client.get(), player), action })
    const suspended = await client.get()
    assert.equal(suspended.players[0].status, 'suspended')
    assert.deepEqual(suspended.players[0].restrictions, ['publishing'])
    assert.equal(suspended.audit[0].after, 'suspended, publishing restricted')
    await client.post({ ...reviewed(suspended, player), action: 'restore-creation' }, 403)
    await client.post({ ...reviewed(suspended, player), action: 'restore-account' })
    const active = await client.get()
    assert.equal(active.players[0].status, 'active')
    assert.equal(active.players[0].suspendedUntil, undefined)
    assert.deepEqual(active.players[0].restrictions, ['publishing'])
    await client.post({ ...reviewed(active, player), action: 'restore-publishing' })
    assert.deepEqual((await client.get()).players[0].restrictions, [])
})

test('suspensions expire after 24 hours and restore clears persistent restrictions and bans', async (t) => {
    const client = await api(t)
    for (const action of ['restrict-creation', 'restrict-publishing', 'suspend'])
        await client.post({ ...reviewed(await client.get(), player), action })
    client.advance(86_399_999)
    const suspended = await client.get()
    assert.equal(suspended.players[0].status, 'suspended')
    client.advance(1)
    const expired = await client.get()
    assert.equal(expired.players[0].status, 'active')
    assert.deepEqual(expired.players[0].restrictions, ['creation', 'publishing'])
    assert.equal(expired.audit[0].action, 'expire')
    await client.post({ ...reviewed(suspended, player), action: 'restore' }, 409)
    await client.post({ ...reviewed(await client.get(), player), action: 'ban' })
    await client.post({ ...reviewed(await client.get(), player), action: 'note', reason: 'Pending appeal' })
    assert.equal((await client.get()).players[0].status, 'banned')
    await client.post({ ...reviewed(await client.get(), player), action: 'restore' })
    const restored = await client.get()
    assert.equal(restored.players[0].status, 'active')
    assert.deepEqual(restored.players[0].restrictions, [])
    assert.equal(restored.audit[1].reason, 'Pending appeal')
})

test('game moderation preserves previous state, historical traffic and first-party deployments', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    await client.post({ ...reviewed(initial, { ...game, targetId: 'apex' }), action: 'disable' }, 403)
    client.advance(5000)
    for (const [action, expected] of [
        ['disable', 'disabled'],
        ['remove', 'removed'],
        ['restore', 'disabled'],
        ['restore', 'published'],
        ['unpublish', 'unpublished'],
        ['restore', 'published'],
    ]) {
        await client.post({ ...reviewed(await client.get(), game), action })
        const data = await client.get()
        assert.equal(data.games.find((g) => g.id === game.targetId)?.status, expected)
        assert.equal(
            data.servers.some((s) => s.gameId === game.targetId),
            expected === 'published',
        )
        assert.deepEqual(data.history.at(-2), initial.history.at(-1))
    }
})

test('a stale restore cannot lift a newer ban or resolve an open report', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    await client.post({ ...player, action: 'suspend' }, 400)
    await client.post({ ...reviewed(initial, player), action: 'suspend' })
    const suspended = reviewed(await client.get(), player)
    await client.post({ ...suspended, action: 'ban' })
    const banned = await client.get()
    await client.post({ ...suspended, action: 'restore', reportId: initial.reports[0].id }, 409)
    const after = await client.get()
    assert.equal(after.players[0].status, 'banned')
    assert.deepEqual(after.players, banned.players)
    assert.deepEqual(after.reports, initial.reports)
    assert.equal(after.audit[0].success, false)
    assert.equal(after.audit[0].before, after.audit[0].after)
})

test('only one restore can pop a removal from a disabled game', async (t) => {
    const client = await api(t)
    const initial = await client.get()
    await client.post({ ...reviewed(initial, game), action: 'disable', reason: '  Pending review  ' })
    await client.post({ ...reviewed(await client.get(), game), action: 'remove', reason: 'Confirmed violation' })
    const restore = { ...reviewed(await client.get(), game), action: 'restore', reason: 'Appeal accepted' }
    await client.post(restore)
    await client.post(restore, 409)
    const disabled = await client.get()
    assert.equal(disabled.games.find((g) => g.id === game.targetId)?.status, 'disabled')
    assert(!disabled.servers.some((s) => s.gameId === game.targetId))
    await client.post({ ...reviewed(disabled, game), action: 'restore', reason: 'Asset replaced' })
    const final = await client.get()
    assert(final.servers.some((s) => s.gameId === game.targetId))
    const history = (data: Snapshot) =>
        data.audit.filter((entry) => entry.targetType === 'game' && entry.targetId === game.targetId)
    const entries = history(final)
    assert.deepEqual(entries.slice(5), history(initial))
    assert.deepEqual(
        entries
            .slice(0, 5)
            .map(({ action, before, after, success, reason }) => [action, before, after, success, reason]),
        [
            ['restore', 'disabled', 'published', true, 'Asset replaced'],
            ['restore', 'disabled', 'disabled', false, staleTargetMessage],
            ['restore', 'removed', 'disabled', true, 'Appeal accepted'],
            ['remove', 'disabled', 'removed', true, 'Confirmed violation'],
            ['disable', 'published', 'disabled', true, 'Pending review'],
        ],
    )
})

test('only admins may change alert thresholds, and every attempt leaves a safe audit record', async (t) => {
    for (const role of ['viewer', 'moderator', 'admin'] as const) {
        const client = await api(t, role)
        const initial = await client.get()
        const rules = { ...initial.alertRules, pingMs: 120 }
        const save = (body: object) =>
            fetch(client.url + '/alerts', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            })
        const status = role === 'admin' ? 400 : 403
        assert.equal((await save({ rules, reason: 'pwd=do-not-log' })).status, status)
        assert.equal((await save({ rules: { ...rules, pingMs: -1 }, reason: 'Threshold test' })).status, status)
        assert.equal((await save({ rules: { ...rules, extra: 'do-not-log' }, reason: 'Unknown field' })).status, status)
        const result = await save({ rules, reason: 'Latency budget changed' })
        assert.equal(result.status, role === 'admin' ? 200 : 403)
        const current = await client.get()
        assert.deepEqual(current.alertRules, role === 'admin' ? rules : initial.alertRules)
        if (role === 'viewer') continue
        assert.equal(current.audit[0].action, 'configure-alerts')
        assert.equal(current.audit[0].success, role === 'admin')
        assert.deepEqual(JSON.parse(current.audit[0].before), initial.alertRules)
        assert.deepEqual(JSON.parse(current.audit[0].after), current.alertRules)
        assert(!JSON.stringify(current.audit).includes('do-not-log'))
    }
})

test('the mock unpublished game has a real deployment to restore', async (t) => {
    const client = await api(t, 'moderator')
    const initial = await client.get()
    const forge = initial.games.find((item) => item.id === 'forge')!
    assert.equal(forge.restoreStatus, 'published')
    await client.post({ ...reviewed(initial, { ...game, targetId: forge.id }), action: 'restore' })
    const restored = (await client.get()).games.find((item) => item.id === forge.id)!
    assert.equal(restored.status, 'published')
    assert.deepEqual(restored.deployments, forge.deployments)
})

test('operation dependencies resolve within one generation and form an acyclic graph', () => {
    const run = generationSchema.parse(fixtures(Date.now()).generations[0])
    assert.deepEqual(run.operations[1].dependsOn, ['step-1'])
    const { id, dependsOn, ...legacy } = run.operations[0]
    assert.equal(id, 'step-1')
    assert.deepEqual(dependsOn, [])
    const valid = (...operations: Partial<(typeof run.operations)[number]>[]) =>
        generationSchema.safeParse({ ...run, operations: operations.map((op) => ({ ...legacy, ...op })) }).success
    assert(valid({}, {}))
    assert(valid({ id: 'join', dependsOn: ['a', 'b'] }, { id: 'a' }, { id: 'b', dependsOn: ['a'] }))
    assert(!valid({ id: 'a' }, { id: 'a' }))
    assert(!valid({ dependsOn: ['missing'] }))
    assert(!valid({ id: 'a', dependsOn: ['a'] }))
    assert(!valid({ id: 'a', dependsOn: ['b'] }, { id: 'b', dependsOn: ['a'] }))
    assert(!valid({ id: 'a' }, { id: 'b', dependsOn: ['a', 'a'] }))
})

test('operation changes carry only bounded asset and component identifiers', () => {
    const run = generationSchema.parse(fixtures(Date.now()).generations[0])
    const step = run.operations[2]
    assert.deepEqual(
        step.changes?.map((change) => change.action),
        ['modified', 'removed', 'created'],
    )
    const valid = (changes: unknown[]) =>
        generationSchema.safeParse({ ...run, operations: [{ ...step, dependsOn: [], changes }] }).success
    const asset = step.changes![0]
    assert(valid([]))
    assert(!valid(Array(513).fill(asset)))
    assert(!valid([{ ...asset, contents: 'private' }]))
    for (const id of ['../file', 'token-secret', 'sk-123', 'data:image/png', 'a'.repeat(65)]) {
        assert(!valid([{ ...asset, id }]))
    }
})

test('generation diagnostics and logs keep credential-shaped values out of role-visible metadata', () => {
    const run = fixtures(Date.now()).generations[0]
    const first = { ...run.operations[0], id: 'task-1', dependsOn: [] }
    const next = { ...run.operations[1], id: 'task-2', dependsOn: ['task-1'] }
    const base = { ...run, requestTraceId: 'request~42', release: 'studio-2026.12', operations: [first, next] }
    assert.equal(generationSchema.parse(base).release, base.release)
    const log = { at: run.at, traceId: run.traceId, service: 'Kern', level: 'error', message: 'task-failed' }
    for (const value of ['ghp_SYNTHETIC', 'sk-SYNTHETIC', 'github_pat_SYNTHETIC', 'AKIASYNTHETIC', 'eyJSYNTHETIC']) {
        for (const fields of [
            { requestTraceId: value },
            {
                operations: [
                    { ...first, id: value },
                    { ...next, dependsOn: [value] },
                ],
            },
            { operations: [{ ...first, error: { category: 'provider', code: value } }] },
            { operations: [{ ...first, fallback: { strategy: value, reason: 'TIMEOUT' } }] },
            { operations: [{ ...first, fallback: { strategy: 'cache', reason: value } }] },
        ])
            assert(!generationSchema.safeParse({ ...base, ...fields }).success)
        const saved = generationSchema.parse({ ...base, release: 'build ' + value, model: value })
        const visible = withoutGenerationDetails(saved)
        assert.equal(visible.release, '[redacted]')
        assert(!JSON.stringify(visible).includes(value))
        assert(!logSchema.safeParse({ ...log, message: value }).success)
        assert.equal(logSchema.parse({ ...log, details: value }).details, '[redacted]')
    }
})
