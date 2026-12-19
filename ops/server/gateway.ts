import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { ZodError } from 'zod'
import { operate, readBody, type Identity } from './api.ts'
import type { Store } from './store.ts'
import { streamLogs } from './stream.ts'

export type Authenticate = (req: IncomingMessage) => Promise<Pick<Identity, 'actor' | 'role'> | null>

function authorized(header: string | undefined, token: string) {
    const expected = Buffer.from('Bearer ' + token)
    const actual = Buffer.from(header ?? '')
    return token.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected)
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
            if (path === '/logs' && method === 'GET') {
                const staff = await identify(req)
                if (!staff) return reply(401, { error: 'Staff session required.' })
                const before = Number(route.searchParams.get('before'))
                if (!Number.isSafeInteger(before) || before <= 0) return reply(400, { error: 'Invalid log cursor.' })
                const { logs, logCursor } = store.logPage(before)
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
                const staff = await identify(req)
                if (!staff) return null
                return store.transaction(() => {
                    const time = clock()
                    const current = store.load(time)
                    const state = { ...current, metrics: () => current, opened: false }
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
                    return result
                })
            }
            if (path === '/stream' && method === 'GET')
                return streamLogs(req, res, async () => {
                    const staff = await identify(req)
                    if (!staff) return null
                    const { logs, logCursor } = store.logPage()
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
