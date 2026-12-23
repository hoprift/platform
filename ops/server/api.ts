import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { allowedActions, staleTargetMessage } from '../actions.ts'
import { defaultRules, validRules } from '../alerts.ts'
import { actions } from '../contracts.ts'
import type { AuditEntry, Game, ModerationRequest, Player, Role, Snapshot } from '../contracts.ts'
import { streamLogs } from './stream.ts'
import { fixtures } from './fixtures.ts'
import { monitor, traceLogs, withoutGenerationDetails } from './telemetry.ts'

const day = 86_400_000

export async function readBody(req: IncomingMessage, limit = 4096): Promise<Record<string, unknown> | undefined> {
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return
    let body = ''
    req.setEncoding('utf8')
    try {
        for await (const chunk of req) {
            if (body.length <= limit) body += chunk
        }
        if (body.length > limit) return
        const value = JSON.parse(body)
        if (value && typeof value === 'object' && !Array.isArray(value)) return value
    } catch {
        return
    }
}

function describe(target: Player | Game) {
    if (!('restrictions' in target)) return target.status
    return [target.status, ...target.restrictions.map((r) => r + ' restricted')].join(', ')
}

function validReason(reason: unknown): reason is string {
    return (
        typeof reason === 'string' &&
        reason.length <= 300 &&
        /[^\s\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(reason) &&
        !/\S+@\S+|(?:password|pwd|secret|token|(?:api|private|access)[_ -]?key|authorization|cookie)["']?\s*[:=]|\bbearer\s+\S+/i.test(
            reason,
        )
    )
}

export type Identity = Pick<Snapshot, 'role' | 'actor' | 'environment'>
export type OpsState = Pick<
    Snapshot,
    'games' | 'players' | 'generations' | 'audit' | 'auditCursor' | 'reports' | 'alertRules'
> & {
    previous: Map<string, Game['status'][]>
    metrics: (now: number) => Pick<Snapshot, 'servers' | 'history' | 'logs' | 'logCursor'>
    opened: boolean
}

export function operate(
    state: OpsState,
    identity: Identity,
    now: number,
    path: string,
    method: string,
    body?: Record<string, unknown>,
) {
    const { role, actor, environment } = identity
    const { games, players, generations, audit, reports, previous, metrics } = state
    const viewer = role === 'viewer'
    function reviewedGame(game: Game): Game {
        return { ...game, restoreStatus: previous.get(game.id)?.at(-1) }
    }
    function snapshot(now: number): Snapshot {
        if (!viewer && !state.opened) {
            audit.unshift({
                actor,
                at: now,
                traceId: randomUUID(),
                targetType: 'console',
                targetId: 'ops',
                action: 'read',
                reason: 'Opened ' + environment + ' console as ' + role,
                before: '',
                after: '',
                success: true,
            })
            state.opened = true
        }
        const { servers, history, logs, logCursor } = metrics(now)
        return {
            environment,
            alertRules: state.alertRules,
            actor,
            role,
            now,
            servers,
            history,
            games: viewer
                ? games.map((g) => ({ ...g, creatorId: g.creatorId && 'community' }))
                : games.map(reviewedGame),
            logCursor,
            logs: viewer
                ? logs.map((log) => ({
                      ...log,
                      playerId: undefined,
                      sessionId: undefined,
                      details: undefined,
                      exception: undefined,
                  }))
                : logs,
            players: viewer ? [] : role === 'admin' ? players : players.map((p) => ({ ...p, email: undefined })),
            audit: viewer ? [] : audit,
            auditCursor: viewer ? undefined : state.auditCursor,
            reports: viewer ? [] : reports,
            generations: viewer ? [] : role === 'admin' ? generations : generations.map(withoutGenerationDetails),
        }
    }

    function moderate(body: Partial<ModerationRequest> | undefined, now: number) {
        const { targetType, targetId, targetRevision, action, reason, reportId } = body ?? {}
        const target =
            targetType === 'player'
                ? players.find((p) => p.id === targetId)
                : targetType === 'game'
                  ? games.find((g) => g.id === targetId)
                  : undefined
        const report = reports.find((r) => r.id === reportId && r.targetType === targetType && r.targetId === targetId)
        const before = target ? describe(target) : ''
        const entry: AuditEntry = {
            at: now,
            actor,
            traceId: randomUUID(),
            targetType: target && targetType ? targetType : 'console',
            targetId: target?.id ?? 'ops',
            action: action && actions.includes(action) ? action : 'invalid',
            before,
            after: before,
            success: false,
            reason: '',
        }
        function reject(status: number, error: string) {
            audit.unshift({ ...entry, reason: error })
            return { status, error }
        }
        if (viewer) return reject(403, 'Viewer access is read-only.')
        if (!body) return reject(400, 'Send a JSON moderation request.')
        if (!target) return reject(404, 'Target not found.')
        if (!action || entry.action === 'invalid') return reject(400, 'Invalid action.')
        if (!validReason(reason))
            return reject(400, 'Enter a reason of 1–300 characters without credentials or email addresses.')
        if (typeof targetRevision !== 'string' || !targetRevision)
            return reject(400, 'Include the revision of the record you reviewed.')
        if (targetRevision !== target.revision) return reject(409, staleTargetMessage)
        if (reportId !== undefined && (!report || report.status !== 'open'))
            return reject(409, 'Report unavailable for this target.')
        const reviewed = 'restrictions' in target ? target : reviewedGame(target)
        if (action === 'dismiss' ? !report : !allowedActions(role, reviewed).includes(action))
            return reject(403, 'Action unavailable for this role or target.')

        if ('restrictions' in target) {
            if (action === 'suspend') {
                target.status = 'suspended'
                target.suspendedUntil = now + day
            } else if (action === 'ban' || action === 'restore' || action === 'restore-account') {
                target.status = action === 'ban' ? 'banned' : 'active'
                delete target.suspendedUntil
                if (action === 'restore') target.restrictions = []
            } else if (action === 'restrict-creation' || action === 'restrict-publishing') {
                target.restrictions.push(action.slice('restrict-'.length))
            } else if (action === 'restore-creation' || action === 'restore-publishing') {
                target.restrictions = target.restrictions.filter(
                    (capability) => capability !== action.slice('restore-'.length),
                )
            }
        } else {
            const stack = previous.get(target.id) ?? []
            if (action === 'restore') target.status = stack.pop()!
            if (action === 'disable' || action === 'unpublish' || action === 'remove') {
                stack.push(target.status)
                previous.set(target.id, stack)
                target.status = ({ disable: 'disabled', unpublish: 'unpublished', remove: 'removed' } as const)[action]
            }
        }
        target.revision = randomUUID()
        if (report) {
            entry.before += ' · ' + report.id + ' open'
            report.status = 'resolved'
        }
        const after = describe(target) + (report ? ' · ' + report.id + ' resolved' : '')
        audit.unshift({ ...entry, after, reason: reason.trim(), success: true })
    }

    if (path === '/alerts' && method === 'PUT') {
        const reason = body?.reason
        const rules = body?.rules
        const before = JSON.stringify(state.alertRules)
        const denied = role !== 'admin'
        const error = denied
            ? 'Only admins can configure alerts.'
            : !validRules(rules) || !validReason(reason)
              ? 'Provide valid thresholds and a reason without sensitive data.'
              : ''
        if (!error && validRules(rules)) state.alertRules = rules
        audit.unshift({
            at: now,
            actor,
            traceId: randomUUID(),
            targetType: 'console',
            targetId: 'alerts',
            action: 'configure-alerts',
            before,
            after: JSON.stringify(state.alertRules),
            reason: error || String(reason).trim(),
            success: !error,
        })
        return { status: error ? (denied ? 403 : 400) : 200, data: error ? { error } : { rules: state.alertRules } }
    }
    const write = path === '/actions' && method === 'POST'
    if (!write && !(path === '/' && method === 'GET')) return { status: 404, data: { error: 'Route not found.' } }
    for (const player of players) {
        if (player.suspendedUntil && player.suspendedUntil <= now) {
            const at = player.suspendedUntil
            const before = describe(player)
            player.status = 'active'
            delete player.suspendedUntil
            player.revision = randomUUID()
            audit.unshift({
                at,
                actor: 'System',
                traceId: randomUUID(),
                targetType: 'player',
                targetId: player.id,
                action: 'expire',
                reason: '24-hour suspension expired.',
                before,
                after: describe(player),
                success: true,
            })
        }
    }
    // Finalize elapsed samples with the deployments that were live before this write.
    if (write) metrics(now)
    const failure = write && moderate(body, now)
    return failure ? { status: failure.status, data: { error: failure.error } } : { status: 200, data: snapshot(now) }
}

export function createApi(role: Role, clock = Date.now) {
    if (!['admin', 'moderator', 'viewer'].includes(role)) throw Error('Invalid Ops role')
    const actor = role === 'admin' ? 'Alex Morgan' : role === 'moderator' ? 'Riley Chen' : 'Jamie Park'
    const identity: Identity = { actor, role, environment: 'mock' }
    const start = clock()
    const seed = fixtures(start)
    const metrics = monitor(seed.games, start)
    const traces = traceLogs(seed.generations)
    const state: OpsState = {
        ...seed,
        previous: new Map(
            seed.games.filter((game) => game.status === 'unpublished').map((game) => [game.id, ['published']]),
        ),
        alertRules: defaultRules,
        opened: false,
        metrics(now) {
            const { servers, history, live } = metrics(now)
            return { servers, history, logs: [...live, ...traces].sort((a, b) => b.at - a.at) }
        },
    }
    return async (req: IncomingMessage, res: ServerResponse) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        const path = req.url?.split('?')[0] ?? '/'
        if (path === '/stream' && req.method === 'GET')
            return streamLogs(req, res, async () => {
                const { data } = operate(state, identity, clock(), '/', 'GET')
                return 'logs' in data ? data : null
            })
        const body = req.method === 'GET' ? undefined : await readBody(req)
        const result = operate(state, identity, clock(), path, req.method ?? '', body)
        res.statusCode = result.status
        res.end(JSON.stringify(result.data))
    }
}
