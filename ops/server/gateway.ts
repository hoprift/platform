import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { ZodError } from 'zod'
import { operate, readBody, type Identity } from './api.ts'
import { staffIdentity } from './auth.ts'
import type { Store } from './store.ts'
import type { Snapshot } from '../contracts.ts'
import { withoutGenerationDetails } from './telemetry.ts'
import { streamLogs } from './stream.ts'

export type Authenticate = (req: IncomingMessage) => Promise<Pick<Identity, 'actor' | 'role'> | null>

function authorized(header: string | undefined, token: string) {
    const expected = Buffer.from('Bearer ' + token)
    const actual = Buffer.from(header ?? '')
    return token.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected)
}

// Only callers omitting both headers request a separately audited bulk read.
function requestedView(scope: unknown, viewId: unknown) {
    if (scope === undefined && viewId === undefined) return
    if (typeof scope === 'string' && typeof viewId === 'string' && /^[a-f0-9-]{36}$/.test(viewId)) {
        try {
            const decoded = decodeURIComponent(scope)
            if (
                /^(overview|players|reports|games|logs|servers|tokens|history|traces|insights|audit)(?:\/[^/]+)?$/.test(
                    decoded,
                )
            )
                return decoded
        } catch {
            // A malformed bookmark receives the same limited fields as an unknown route.
        }
    }
    return 'overview'
}

function scopeSnapshot(data: Snapshot, view: string) {
    const [page, id] = view.split('/')
    const report = page === 'reports' ? data.reports.find((r) => r.id === id) : undefined
    const target = report ? report.targetId : id
    const targetType = page === 'players' ? 'player' : page === 'games' ? 'game' : report?.targetType
    const selected = page === 'traces' ? id || data.generations[0]?.traceId : undefined
    if (page !== 'history' && page !== 'insights') {
        data.generations = data.generations.map((run) =>
            run.traceId === selected ? run : withoutGenerationDetails(run),
        )
    }
    if (page === 'history')
        data.generations = data.generations.map((run) => ({ ...withoutGenerationDetails(run), prompt: run.prompt }))
    if (page === 'insights')
        data.generations = data.generations.map((run) => ({
            ...run,
            prompt: undefined,
            response: undefined,
            request: undefined,
            operations: run.operations.map((op) => ({ ...op, output: '' })),
        }))
    data.players = data.players.map((player) =>
        player.id === target && targetType === 'player'
            ? player
            : {
                  ...player,
                  email: page === 'players' && !id ? player.email : undefined,
                  transactions: [],
                  friends: [],
                  matches: [],
              },
    )
    data.reports = data.reports.map((report) =>
        page === 'reports' && id === report.id ? report : { ...report, evidence: '' },
    )
    if (page !== 'audit') {
        data.auditCursor = undefined
        data.audit = data.audit.filter((entry) => entry.targetType === targetType && entry.targetId === target)
    }
    const known =
        page === 'players' ? data.players : page === 'reports' ? data.reports : page === 'games' ? data.games : []
    const resource =
        page === 'traces'
            ? data.generations.find((r) => r.traceId === selected)?.traceId
            : known.find((item) => item.id === id)?.id
    return resource ? page + '/' + resource : page
}

export function gateway(
    store: Store,
    origin: string,
    identify: Authenticate,
    ingestToken: string,
    clock = Date.now,
    policyToken = '',
) {
    if (policyToken && (policyToken.length < 32 || policyToken === ingestToken))
        throw Error('Configure a separate policy credential of at least 32 characters.')
    if (ingestToken.length < 32) throw Error('Configure a server-only ingestion credential of at least 32 characters.')
    const views = new Map<string, number>()
    async function authenticate(req: IncomingMessage) {
        const result = staffIdentity.safeParse(await identify(req))
        return result.success ? result.data : null
    }
    return async (req: IncomingMessage, res: ServerResponse) => {
        const method = req.method ?? ''
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Content-Type', 'application/json')
        function reply(status: number, data: unknown) {
            res.statusCode = status
            res.end(JSON.stringify(data))
        }
        try {
            const route = new URL(req.url ?? '/', 'http://localhost')
            const path = route.pathname
            if (path === '/policy' && method === 'GET') {
                if (req.headers.origin || !authorized(req.headers.authorization, policyToken))
                    return reply(401, { error: 'Policy authorization required.' })
                const player = route.searchParams.get('playerId')
                const game = route.searchParams.get('gameId')
                if (!player || player.length > 512 || game === '' || (game && [...game].length > 512))
                    return reply(400, { error: 'Invalid policy target.' })
                return reply(200, store.policy(player, game, clock()))
            }
            if (path === '/ingest' && method === 'POST') {
                if (req.headers.origin || !authorized(req.headers.authorization, ingestToken))
                    return reply(401, { error: 'Service authorization required.' })
                const batch = await readBody(req, 2_000_000)
                store.ingest(batch, clock())
                return reply(202, { accepted: true })
            }
            if (
                (req.headers.origin && req.headers.origin !== origin) ||
                (method !== 'GET' && req.headers.origin !== origin)
            )
                return reply(403, { error: 'Invalid request origin.' })
            if (path === '/audit' && method === 'GET') {
                const staff = await authenticate(req)
                if (!staff) return reply(401, { error: 'Staff session required.' })
                if (staff.role === 'viewer') return reply(403, { error: 'Moderator access required.' })
                const before = Number(route.searchParams.get('before'))
                if (!Number.isSafeInteger(before) || before <= 0) return reply(400, { error: 'Invalid audit cursor.' })
                const page = store.auditPage(before)
                store.auditLogRead(staff, 'audit', clock())
                return reply(200, { ...staff, environment: store.environment, ...page })
            }
            if (path === '/logs' && method === 'GET') {
                const staff = await authenticate(req)
                if (!staff) return reply(401, { error: 'Staff session required.' })
                const before = Number(route.searchParams.get('before'))
                if (!Number.isSafeInteger(before) || before <= 0) return reply(400, { error: 'Invalid log cursor.' })
                const { logs, logCursor } = store.logPage(before, clock())
                store.auditLogRead(staff, 'logs', clock())
                return reply(200, {
                    ...staff,
                    environment: store.environment,
                    logCursor,
                    logs:
                        staff.role === 'viewer'
                            ? logs.map((log) => ({
                                  ...log,
                                  playerId: undefined,
                                  sessionId: undefined,
                                  details: undefined,
                                  exception: undefined,
                              }))
                            : logs,
                })
            }
            const body = method === 'GET' ? undefined : await readBody(req)
            async function read() {
                const staff = await authenticate(req)
                if (!staff) return null
                return store.transaction(() => {
                    const time = clock()
                    const current = store.load(time)
                    const scope = req.headers['x-ops-scope']
                    const viewId = req.headers['x-ops-view']
                    const view = requestedView(scope, viewId)
                    const state = { ...current, metrics: () => current, opened: !!view }
                    const count = state.audit.length
                    const result = operate(
                        state,
                        { ...staff, environment: store.environment },
                        time,
                        path,
                        method,
                        body,
                    )
                    store.persist(state, state.audit.slice(0, state.audit.length - count), time)
                    if (view && 'environment' in result.data && staff.role !== 'viewer') {
                        const target = scopeSnapshot(result.data, view)
                        const key = JSON.stringify([staff.actor, staff.role, viewId, target])
                        if ((views.get(key) ?? 0) <= time) {
                            store.auditScope(staff, target, time)
                            if (views.size >= 4096) views.delete(views.keys().next().value!)
                            views.set(key, time + 300_000)
                        }
                    }
                    return result
                })
            }
            if (path === '/stream' && method === 'GET')
                return streamLogs(req, res, async () => {
                    const staff = await authenticate(req)
                    if (!staff || res.destroyed || res.writableEnded) return null
                    const { logs, logCursor } = store.logPage(undefined, clock())
                    if (!res.headersSent) store.auditLogRead(staff, 'stream', clock())
                    return {
                        ...staff,
                        logCursor,
                        environment: store.environment,
                        logs:
                            staff.role === 'viewer'
                                ? logs.map((log) => ({
                                      ...log,
                                      playerId: undefined,
                                      sessionId: undefined,
                                      details: undefined,
                                      exception: undefined,
                                  }))
                                : logs,
                    }
                })
            const result = await read()
            if (!result) return reply(401, { error: 'A Hoprift staff session is required.' })
            reply(result.status, result.data)
        } catch (error) {
            if (error instanceof ZodError) return reply(400, { error: 'Invalid telemetry batch.' })
            reply(503, { error: 'Ops service unavailable.' })
        }
    }
}
