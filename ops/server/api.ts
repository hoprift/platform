import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { allowedActions, staleTargetMessage } from '../actions.ts'
import { defaultRules, validRules } from '../alerts.ts'
import { actions } from '../contracts.ts'
import type { AuditEntry, Game, ModerationRequest, Player, Role, Snapshot } from '../contracts.ts'
import { fixtures } from './fixtures.ts'
import { monitor, traceLogs } from './telemetry.ts'

const day = 86_400_000

async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return
    let body = ''
    req.setEncoding('utf8')
    try {
        for await (const chunk of req) {
            if (body.length <= 4096) body += chunk
        }
        if (body.length > 4096) return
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
        reason.trim().length > 0 &&
        reason.length <= 300 &&
        !/\S+@\S+|(?:password|pwd|secret|token|(?:api|private|access)[_ -]?key|authorization|cookie)["']?\s*[:=]|\bbearer\s+\S+/i.test(
            reason,
        )
    )
}

export function createApi(role: Role, clock = Date.now) {
    if (!['admin', 'moderator', 'viewer'].includes(role)) throw Error('Invalid Ops role')
    const actor = role === 'admin' ? 'Alex Morgan' : role === 'moderator' ? 'Riley Chen' : 'Jamie Park'
    const start = clock()
    const { games, players, generations, audit, reports } = fixtures(start)
    const metrics = monitor(games, start)
    const traces = traceLogs(generations)
    const previous = new Map<string, Game['status'][]>()
    const viewer = role === 'viewer'
    let opened = false
    let alertRules = defaultRules

    function snapshot(now: number): Snapshot {
        if (!viewer && !opened) {
            audit.unshift({
                actor,
                at: now,
                traceId: randomUUID(),
                targetType: 'console',
                targetId: 'ops',
                action: 'read',
                reason: 'Opened mock console as ' + role,
                before: '',
                after: '',
                success: true,
            })
            opened = true
        }
        const { servers, history, live } = metrics(now)
        const logs = [...live, ...traces].sort((a, b) => b.at - a.at)
        return {
            environment: 'mock',
            alertRules,
            actor,
            role,
            now,
            servers,
            history,
            games: viewer ? games.map((g) => ({ ...g, creatorId: g.creatorId && 'community' })) : games,
            logs: viewer
                ? logs.map((log) => ({ ...log, playerId: undefined, sessionId: undefined, details: undefined }))
                : logs,
            players: viewer ? [] : role === 'admin' ? players : players.map((p) => ({ ...p, email: undefined })),
            audit: viewer ? [] : audit,
            reports: viewer ? [] : reports,
            generations: viewer
                ? []
                : role === 'admin'
                  ? generations
                  : generations.map((run) => ({
                        ...run,
                        prompt: undefined,
                        response: undefined,
                        operations: run.operations.map((op) => ({ ...op, input: '', output: '' })),
                    })),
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
        if (action === 'dismiss' ? !report : !allowedActions(role, target).includes(action))
            return reject(403, 'Action unavailable for this role or target.')

        if ('restrictions' in target) {
            if (action === 'suspend') {
                target.status = 'suspended'
                target.suspendedUntil = now + day
            } else if (action === 'ban' || action === 'restore') {
                target.status = action === 'ban' ? 'banned' : 'active'
                delete target.suspendedUntil
                if (action === 'restore') target.restrictions = []
            } else if (action === 'restrict-creation' || action === 'restrict-publishing') {
                target.restrictions.push(action.slice('restrict-'.length))
            }
        } else {
            const stack = previous.get(target.id) ?? []
            if (action === 'restore') target.status = stack.pop() ?? 'published'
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

    return async (req: IncomingMessage, res: ServerResponse) => {
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        const path = req.url?.split('?')[0]
        if (path === '/alerts' && req.method === 'PUT') {
            const body = await readBody(req)
            const reason = body?.reason
            const rules = body?.rules
            const before = JSON.stringify(alertRules)
            const denied = role !== 'admin'
            const error = denied
                ? 'Only admins can configure alerts.'
                : !validRules(rules) || !validReason(reason)
                  ? 'Provide valid thresholds and a reason without sensitive data.'
                  : ''
            if (!error && validRules(rules)) alertRules = rules
            audit.unshift({
                at: clock(),
                actor,
                traceId: randomUUID(),
                targetType: 'console',
                targetId: 'alerts',
                action: 'configure-alerts',
                before,
                after: JSON.stringify(alertRules),
                reason: error || String(reason).trim(),
                success: !error,
            })
            res.statusCode = error ? (denied ? 403 : 400) : 200
            res.end(JSON.stringify(error ? { error } : { rules: alertRules }))
            return
        }
        const write = path === '/actions' && req.method === 'POST'
        if (!write && !(path === '/' && req.method === 'GET')) {
            res.statusCode = 404
            res.end(JSON.stringify({ error: 'Route not found.' }))
            return
        }
        const body = write ? await readBody(req) : undefined
        const now = clock()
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
        if (failure) res.statusCode = failure.status
        res.end(JSON.stringify(failure ? { error: failure.error } : snapshot(now)))
    }
}
