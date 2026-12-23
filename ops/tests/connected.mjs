import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { request } from 'playwright-core'

const ops = resolve(import.meta.dirname, '..')
const platform = resolve(ops, process.env.KERN_ROOT || '../kern', 'platform')
const pg = (name) => (process.env.PG_BIN ? resolve(ops, process.env.PG_BIN, name) : name)
const host = '127.0.0.1'
async function freePort(port = 0) {
    const server = createServer().listen(port, host)
    await once(server, 'listening')
    const selected = server.address().port
    await new Promise((done) => server.close(done))
    return selected
}

// Kern's local mode binds these fixed ports. Fail before contacting any existing services.
const auth = 'http://' + host + ':' + (await freePort(5190))
const api = 'http://' + host + ':' + (await freePort(5191))
const pgPort = String(await freePort())
const password = randomUUID()
const context = await request.newContext({ timeout: 5000, maxRedirects: 0 })
const tmp = mkdtempSync(join(tmpdir(), 'ops-connected-'))
const data = join(tmp, 'data')
const local = { PATH: process.env.PATH, HOME: tmp, LC_ALL: 'C' }
const children = []
let interrupted = false
for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
        interrupted = true
    })

async function start(name, cmd, args, cwd, env) {
    const child = spawn(cmd, args, { cwd, env, stdio: 'ignore' })
    await once(child, 'spawn')
    children.push({ name, child })
}

async function until(description, check) {
    const deadline = Date.now() + 15000
    do {
        if (interrupted) throw Error('Interrupted')
        for (const { name, child } of children) {
            if (child.exitCode !== null || child.signalCode) throw Error(name + ' exited before test completion')
        }
        const result = await check()
        if (result) return result
        await delay(250)
    } while (Date.now() < deadline)
    throw Error('Timed out waiting for ' + description)
}
const ready = (url) =>
    until(url, () =>
        fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(1000) }).then(
            (r) => r.ok,
            () => false,
        ),
    )

try {
    const passwordFile = join(tmp, 'password')
    writeFileSync(passwordFile, password, { mode: 0o600 })
    execFileSync(
        pg('initdb'),
        ['-D', data, '-U', 'ops', '--auth=scram-sha-256', '--pwfile=' + passwordFile, '--no-locale', '--encoding=UTF8'],
        { env: local },
    )
    await start('PostgreSQL', pg('postgres'), ['-D', data, '-k', '', '-h', host, '-p', pgPort], tmp, local)
    await until(
        'PostgreSQL',
        () =>
            spawnSync(pg('pg_isready'), ['-h', host, '-p', pgPort, '-U', 'ops', '-d', 'postgres'], { env: local })
                .status === 0,
    )
    const port = String(await freePort())
    const origin = 'http://' + host + ':' + port
    const db = {
        ...local,
        DATABASE_URL: 'postgresql://ops:' + password + '@' + host + ':' + pgPort + '/postgres',
        HOPRIFT_ORIGIN: auth,
    }
    const tokens = { OPS_POLICY_TOKEN: randomUUID(), OPS_INGEST_TOKEN: randomUUID() }
    await start('Better Auth', process.execPath, ['auth.ts'], platform, {
        ...db,
        BETTER_AUTH_SECRET: randomUUID() + randomUUID(),
    })
    await ready(auth + '/healthz')
    const signup = await context.post(auth + '/api/auth/sign-up/email', {
        headers: { origin: auth },
        data: { name: 'Operator', email: 'operator@example.test', password: randomUUID() },
    })
    assert.equal(signup.status(), 200, 'Better Auth signup')
    const id = (await signup.json()).user.id
    await start('Ops', process.execPath, ['server/start.ts'], ops, {
        ...local,
        ...tokens,
        PORT: port,
        OPS_STAFF: JSON.stringify({ [id]: 'admin' }),
        OPS_ORIGIN: origin,
        OPS_ENVIRONMENT: 'staging',
        OPS_AUTH_ORIGIN: auth,
        OPS_STORE: join(tmp, 'ops.sqlite'),
    })
    await ready(origin)
    async function read() {
        const response = await context.get(origin + '/api/ops')
        assert.equal(response.status(), 200, 'Ops snapshot')
        return response.json()
    }
    assert.equal((await read()).role, 'admin')
    assert.equal((await fetch(origin + '/api/ops', { redirect: 'manual' })).status, 401)
    console.log('Connected Hoprift account, denied anonymous request')

    const apiDir = join(platform, 'api')
    await start('Kern', join(apiDir, 'target/debug/hoprift-api'), [], apiDir, {
        ...db,
        ...tokens,
        OPS_INGEST_URL: origin + '/api/ops/ingest',
        OPS_POLICY_URL: origin + '/api/ops/policy',
    })
    await ready(api + '/healthz')
    const tokenResponse = await context.get(auth + '/api/auth/token')
    assert.equal(tokenResponse.status(), 200, 'Better Auth JWT')
    const authorization = 'Bearer ' + (await tokenResponse.json()).token
    async function call(path, data, expected = 200) {
        const response = await context.fetch(api + path, {
            method: data ? 'POST' : 'GET',
            headers: { authorization },
            data,
        })
        assert.equal(response.status(), expected, path)
        if (expected === 200) return response.json()
    }
    await call('/api/me')
    await until('profile and catalog', async () => {
        const snapshot = await read()
        return snapshot.players.some((p) => p.id === id) && snapshot.games.some((g) => g.id === 'apex')
    })
    console.log('Loaded authenticated profile and first-party games via exporter')

    await call('/api/reports', {
        targetType: 'game',
        targetId: 'apex',
        reason: 'Test report',
        detail: 'Synthetic data',
    })
    await until('game report', async () => (await read()).reports.some((r) => r.targetId === 'apex'))
    const project = {
        id: 'demo-a',
        title: 'Private',
        mode: 'collect',
        playerMode: 'singleplayer',
        difficulty: 'Normal',
        theme: 'Ocean',
        updated: Date.now(),
        runs: 0,
        best: 0,
        chat: [{ prompt: 'Add a ramp', reply: 'Ramp added', clientProcessingMs: 167 }],
    }
    await call('/api/studio/projects', { requestId: randomUUID(), project })
    const generation = await until('Studio generation', async () =>
        (await read()).generations.find((g) => g.prompt === 'Add a ramp'),
    )
    assert.equal(generation.operations[0]?.durationMs, 167)
    assert(generation.requestTraceId)
    console.log('Ingested a report and a real Studio save')

    async function action(action) {
        const player = (await read()).players.find((p) => p.id === id)
        const response = await context.post(origin + '/api/ops/actions', {
            headers: { origin },
            data: {
                action,
                reason: 'Synthetic policy test',
                targetId: id,
                targetType: 'player',
                targetRevision: player.revision,
            },
        })
        assert.equal(response.status(), 200, action)
    }
    await action('warn')
    assert((await call('/api/me')).moderationWarningAt)
    await action('restrict-creation')
    const retry = { ...project, id: 'demo-b' }
    await call('/api/studio/projects', { requestId: randomUUID(), project: retry }, 403)
    await action('restore-creation')
    await call('/api/studio/projects', { requestId: randomUUID(), project: retry })
    await action('suspend')
    await call('/api/me', undefined, 403)
    await action('restore')
    await call('/api/me')
    console.log('Warned, restricted, suspended and restored with policy enforcement')

    await until('correlated Studio request and database sample', async () => {
        const { logs, history } = await read()
        return (
            logs.some(
                (log) =>
                    log.traceId === generation.requestTraceId &&
                    log.message === 'studio.request' &&
                    log.statusCode === 200,
            ) && history.some((sample) => sample.requestsPerSec > 0 && sample.dbMs > 0)
        )
    })
    console.log('Correlated Studio request and measured live database latency')
} finally {
    for (const { name, child } of children.reverse()) {
        if (child.exitCode !== null || child.signalCode) continue
        const exited = once(child, 'exit')
        child.kill(name === 'PostgreSQL' ? 'SIGINT' : 'SIGTERM')
        const timeout = setTimeout(() => child.kill('SIGKILL'), 5000)
        await exited
        clearTimeout(timeout)
    }
    rmSync(tmp, { recursive: true, force: true })
    await context.dispose()
}
