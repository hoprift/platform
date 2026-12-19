import type { Game, Generation, LogEntry, Sample, Server } from '../contracts.ts'

const interval = 5000
const regions = ['Frankfurt', 'Virginia', 'Singapore', 'London', 'Tokyo', 'Oregon']

function instances(games: Game[], now: number, previous?: ReadonlyMap<string, number>) {
    const tick = Math.floor(now / interval)
    const starts = new Map<string, number>()
    const servers = games.flatMap((game, i) => {
        if (game.status !== 'published') return []
        return Array.from({ length: i < 2 ? 3 : 2 }, (_, shard) => {
            const id = game.id + '-' + (shard + 1)
            // Only instances already running at startup inherit a deployment time.
            const startedAt = (previous ? previous.get(id) : game.deployments[0]?.at) ?? now
            starts.set(id, startedAt)
            const n = i * 3 + shard
            const degraded = n === 4
            const wave = Math.sin(tick / 6 + n * 2)
            const players = Math.max(0, Math.round(1900 * 0.81 ** i + wave * 52 + 8 * Math.sin(tick + n)))
            return {
                id,
                gameId: game.id,
                region: regions[n % regions.length],
                status: degraded ? 'degraded' : 'healthy',
                players,
                sessions: players + 5 + n,
                uptimeSeconds: Math.max(0, Math.floor((now - startedAt) / 1000)),
                matches: Math.floor((players * 0.88) / (3 + (n % 3))),
                cpu: Math.round((degraded ? 91 : 32 + (n % 5) * 7) + wave * 5),
                memory: Math.round((degraded ? 84 : 46 + (n % 6) * 5) + wave * 3),
                networkMbps: Math.round(players * 0.12),
                fps: Math.round((degraded ? 47 : 59) + wave),
                tickRate: degraded ? 48 : 60,
                pingMs: Math.round((degraded ? 152 : 19 + n) + wave * 8),
                lossPct: degraded ? 2.4 : (n % 4) / 10,
                disconnects: degraded ? 28 : n % 6,
            } satisfies Server
        })
    })
    return { servers, starts }
}

function sample(at: number, players: number, matches: number): Sample {
    const wave = Math.sin(at / 83_000)
    return {
        at,
        players,
        matches,
        requestsPerSec: Math.max(0, Math.round(players * 0.072 + wave * 86)),
        latencyMs: Math.round(23 + players / 450 + 12 * wave),
        errorPct: Math.round(19 + 10 * wave) / 100,
        dbMs: Math.round(7 + wave * 3),
    }
}

// Seed five-minute buckets once, so moderating a game never rewrites past traffic.
export function monitor(games: Game[], start: number) {
    const initial = instances(games, start)
    let activeStarts = initial.starts
    const series: Sample[] = []
    const live: LogEntry[] = []
    function measure(at: number, servers: Server[], factor = 1) {
        const players = servers.reduce((n, server) => n + server.players, 0)
        const matches = servers.reduce((n, server) => n + server.matches, 0)
        return sample(at, Math.round(players * factor), Math.round(matches * factor))
    }
    const bucket = 300_000
    for (let i = 288; i > 0; i--) {
        const volume =
            1 -
            (0.25 * i) / 288 -
            0.22 * Math.sin(i / 87) -
            0.08 * Math.sin(i / 13) -
            0.05 * Math.sin(i / 3) -
            0.026 * Math.sin(i * 1.7)
        series.push(measure(start - i * bucket, initial.servers, volume))
    }
    return (now: number) => {
        const { servers, starts } = instances(games, now, activeStarts)
        activeStarts = starts
        const current = measure(now, servers)
        const last = series.at(-1)!.at
        const elapsed = Math.ceil((now - last) / bucket) - 1
        for (let i = Math.max(1, elapsed - 287); i <= elapsed; i++) {
            const at = last + i * bucket
            series.push(measure(at, instances(games, at, activeStarts).servers))
        }
        series.splice(0, Math.max(0, series.length - 288))
        const tick = Math.floor(now / interval)
        const latest = live.length ? live[0].at / interval : tick - 30
        for (let i = Math.max(latest + 1, tick - 29); i <= tick; i++) {
            live.unshift(heartbeat(i, servers.length ? servers.at(i % servers.length) : undefined))
        }
        live.splice(30)
        return { servers, history: [...series, current], live }
    }
}

// Operation parameters and results can repeat the entire prompt and response.
export function withoutGenerationDetails(run: Generation): Generation {
    return {
        ...run,
        request: undefined,
        prompt: undefined,
        response: undefined,
        operations: run.operations.map((op) => ({ ...op, input: '', output: '' })),
    }
}

export function traceLogs(generations: Generation[]): LogEntry[] {
    return generations.flatMap(({ at, traceId, sessionId, playerId, gameId, operations }) =>
        operations.map(
            (op) =>
                ({
                    at: at + op.startMs + op.durationMs,
                    traceId,
                    sessionId,
                    playerId,
                    gameId,
                    service: op.service,
                    durationMs: op.durationMs,
                    retry: op.retry,
                    timeout: op.status === 'failed' && op.output === 'Asset request timed out',
                    level: op.status === 'failed' ? 'error' : op.status === 'cancelled' ? 'warn' : 'info',
                    message: op.name + (op.retry ? ' retry' : '') + ' ' + op.status + ' in ' + op.durationMs + ' ms',
                    exception:
                        op.status === 'failed'
                            ? {
                                  type: 'OperationError',
                                  code: 'OPERATION_FAILED',
                                  message: `${op.service} failed to complete ${op.name}`,
                              }
                            : undefined,
                    details:
                        op.status === 'failed'
                            ? `OperationError\n    at ${op.name} (pipeline.ts:84)\n    at runStage (studio.ts:219)`
                            : undefined,
                }) satisfies LogEntry,
        ),
    )
}

function heartbeat(tick: number, server?: Server): LogEntry {
    const base = { at: tick * interval, traceId: 'live-' + tick, gameId: server?.gameId }
    if (!server || tick % 7 === 0)
        return { ...base, service: 'Platform', level: 'info', message: 'GET /api/games · 200 OK' }
    if (server.status === 'degraded')
        return {
            ...base,
            service: 'Game server',
            level: 'warn',
            message: server.id + ' exceeded ping threshold',
        }
    return { ...base, service: 'Game server', level: 'info', message: server.id + ' heartbeat received' }
}
