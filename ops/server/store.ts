import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { Snapshot, Game, Player, Report, LogEntry, Server, Generation, Sample, AuditEntry } from '../contracts.ts'
import { defaultRules, type AlertRules } from '../alerts.ts'
import { spanReader } from './spans.ts'
import { batchSchema } from './schema.ts'
import { withoutGenerationDetails } from './telemetry.ts'

const day = 86_400_000

function applyRetention(run: Generation, now: number): Generation {
    if (run.detailsExpired || run.at >= now - 7 * day) return run
    return { ...withoutGenerationDetails(run), detailsExpired: true }
}

// One writer owns the console database. All read-modify-write cycles run synchronously
// inside a transaction, including receipt of the audit record for each decision.
export function openStore(filename: string, environment: Exclude<Snapshot['environment'], 'mock'>) {
    const db = new DatabaseSync(filename)
    db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 3000;
        PRAGMA secure_delete = ON;
        CREATE TABLE IF NOT EXISTS records (
            kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, payload TEXT NOT NULL,
            PRIMARY KEY (kind,id)
        );
        CREATE INDEX IF NOT EXISTS records_at ON records (kind,at DESC);
        CREATE TABLE IF NOT EXISTS frames (
            at INTEGER NOT NULL, server TEXT NOT NULL, total REAL NOT NULL, samples INTEGER NOT NULL,
            PRIMARY KEY(at,server)
        );
        CREATE TABLE IF NOT EXISTS releases (
            game TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(game,at,version)
        );
        CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, payload TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS audit_at ON audit (at DESC);
        CREATE INDEX IF NOT EXISTS audit_target ON audit (json_extract(payload,'$.targetType'));
        CREATE INDEX IF NOT EXISTS policy_warnings ON audit (json_extract(payload,'$.targetId'),at DESC)
            WHERE json_extract(payload,'$.targetType')='player' AND json_extract(payload,'$.action')='warn'
                AND json_extract(payload,'$.success')=1;
        CREATE TRIGGER IF NOT EXISTS immutable BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
        -- REPLACE can bypass delete triggers when recursive_triggers is off.
        CREATE TRIGGER IF NOT EXISTS prevent_audit_replace BEFORE INSERT ON audit
            WHEN EXISTS (SELECT 1 FROM audit WHERE id=NEW.id OR rowid=NEW.rowid)
            BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
        CREATE TRIGGER IF NOT EXISTS retain_moderation BEFORE DELETE ON audit
            WHEN json_extract(OLD.payload,'$.targetType') IS NOT 'console'
            BEGIN SELECT RAISE(ABORT,'audit retention'); END;
        CREATE TRIGGER IF NOT EXISTS retained BEFORE DELETE ON audit WHEN OLD.at > (unixepoch() - 365*86400)*1000
            BEGIN SELECT RAISE(ABORT,'audit retention'); END;
    `)
    const withSpans = spanReader(db)
    const write = db.prepare(
        'INSERT INTO records VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET at=excluded.at,payload=excluded.payload WHERE excluded.at>=records.at',
    )
    const get = db.prepare('SELECT payload FROM records WHERE kind=? AND id=?')
    const select = db.prepare('SELECT payload FROM records WHERE kind=? ORDER BY at DESC LIMIT ?')
    const append = db.prepare('INSERT INTO audit VALUES (?,?,?)')
    const prune = db.prepare('DELETE FROM records WHERE kind=? AND at<?')
    const addFrames = db.prepare(`INSERT INTO frames VALUES (?,?,?,1)
        ON CONFLICT(at,server) DO UPDATE SET total=total+excluded.total,samples=samples+1`)
    const expireFrames = db.prepare('DELETE FROM frames WHERE at<?')
    const frameRates = db.prepare(`SELECT server, SUM(total) / SUM(samples) AS fps FROM frames
        WHERE at>=? AND at<=? GROUP BY server`)
    function save(kind: string, id: string, at: number, data: unknown) {
        write.run(kind, id, at, JSON.stringify(data))
    }
    function one<T>(kind: string, id: string): T | undefined {
        const row = get.get(kind, id)
        return row && JSON.parse(String(row.payload))
    }
    function all<T>(kind: string, limit = -1): T[] {
        return select.all(kind, limit).map((row) => JSON.parse(String(row.payload)))
    }
    function transaction<T>(work: () => T): T {
        db.exec('BEGIN IMMEDIATE')
        try {
            const result = work()
            db.exec('COMMIT')
            return result
        } catch (error) {
            db.exec('ROLLBACK')
            throw error
        }
    }
    db.prepare("INSERT OR IGNORE INTO records VALUES ('config','environment',0,?)").run(JSON.stringify(environment))
    if (one('config', 'environment') !== environment) {
        db.close()
        throw Error('A separate Ops database is required for each environment.')
    }
    const publish = db.prepare('INSERT OR IGNORE INTO releases VALUES (?,?,?)')
    const releases = db.prepare('SELECT version, at FROM releases WHERE game=? ORDER BY at DESC LIMIT 1000')
    // Release jobs may finish before their corresponding catalog record arrives.
    function withReleases(game: Pick<Game, 'id' | 'deployments'>) {
        const events = releases.all(game.id).map(({ version, at }) => ({ version: String(version), at: Number(at) }))
        const versions = new Map(
            [...events, ...game.deployments].map((item) => [JSON.stringify([item.at, item.version]), item]),
        )
        return [...versions.values()].sort((a, b) => b.at - a.at).slice(0, 1000)
    }
    function ingest(input: unknown, now = Date.now()) {
        const batch = batchSchema.parse(input)
        return transaction(() => {
            for (const player of batch.players ?? []) {
                const prior = one<Player>('player', player.id)
                save('player', player.id, now, {
                    ...player,
                    revision: prior?.revision ?? randomUUID(),
                    status: prior?.status ?? 'active',
                    restrictions: prior?.restrictions ?? [],
                    suspendedUntil: prior?.suspendedUntil,
                })
            }
            for (const release of batch.deployments ?? []) {
                if (!publish.run(release.gameId, release.version, release.at).changes) continue
                const game = one<Game>('game', release.gameId)
                if (game)
                    save('game', game.id, now, { ...game, deployments: withReleases(game), revision: randomUUID() })
            }
            for (const game of batch.games ?? []) {
                game.deployments = withReleases(game)
                const prior = one<Game>('game', game.id)
                // Catalog updates must never undo a sanction or transfer ownership.
                if (prior && prior.creatorId !== game.creatorId) throw Error('Game creator changed')
                const stack = one<Game['status'][]>('previous', game.id)
                // A local sanction overlays the latest catalog state. A source removal supersedes it.
                const changed = stack?.length && (game.status === 'removed' || stack[0] !== game.status)
                if (stack && changed) {
                    if (game.status === 'removed') stack.length = 0
                    else stack[0] = game.status
                    save('previous', game.id, now, stack)
                }
                const status = stack?.length && prior ? prior.status : game.status
                const sameContent =
                    prior &&
                    prior.name === game.name &&
                    JSON.stringify(prior.versions) === JSON.stringify(game.versions) &&
                    JSON.stringify(prior.deployments) === JSON.stringify(game.deployments)
                const revision =
                    prior && sameContent && prior.status === status && !changed ? prior.revision : randomUUID()
                save('game', game.id, now, { ...game, status, revision })
            }
            for (const report of batch.reports ?? []) {
                if (!one('report', report.id)) save('report', report.id, now, { ...report, status: 'open' })
            }
            for (const server of batch.servers ?? []) save('server', server.id, now, server)
            // Keep one aggregate per server per second, without player or session identifiers.
            if (batch.frames) {
                expireFrames.run(now - 30_000)
                for (const { serverId, at, fps } of batch.frames) {
                    if (at < now - 30_000 || at > now + 5000) continue
                    addFrames.run(Math.floor(Math.min(now, at) / 1000) * 1000, serverId, fps)
                }
            }
            if (batch.api) {
                const current = serverWindow(now)
                const players = current.reduce((n, s) => n + s.players, 0)
                const matches = current.reduce((n, s) => n + s.matches, 0)
                save('sample', String(batch.api.at), batch.api.at, { ...batch.api, players, matches })
            }
            for (const sample of batch.history ?? []) save('sample', String(sample.at), sample.at, sample)
            for (const log of batch.logs ?? [])
                if (log.at >= now - 14 * day)
                    save('log', log.spanId ? log.traceId + '/' + log.spanId + '/' + log.at : randomUUID(), log.at, log)
            for (const run of batch.generations ?? [])
                if (run.at >= now - 30 * day) save('generation', run.traceId, run.at, applyRetention(run, now))
        })
    }
    function expire(now = Date.now()) {
        transaction(() => {
            prune.run('log', now - 14 * day)
            prune.run('sample', now - 14 * day)
            prune.run('generation', now - 30 * day)
            expireFrames.run(now - 30_000)
            const expired = db
                .prepare(
                    "SELECT payload FROM records WHERE kind='generation' AND at<? AND json_extract(payload,'$.detailsExpired') IS NULL",
                )
                .all(now - 7 * day)
            for (const row of expired) {
                const run = JSON.parse(String(row.payload)) as Generation
                save('generation', run.traceId, run.at, applyRetention(run, now))
            }
            db.prepare("DELETE FROM audit WHERE at<? AND json_extract(payload,'$.targetType')='console'").run(
                Math.min(now, Date.now() - 1000) - 365 * day,
            )
        })
    }
    const latestWarning = db.prepare(`
        SELECT max(at) AS warned FROM audit
        WHERE json_extract(payload,'$.targetType')='player' AND json_extract(payload,'$.targetId')=?
          AND json_extract(payload,'$.action')='warn' AND json_extract(payload,'$.success')=1
    `)
    function policy(playerId: string, gameId: string | null, now: number) {
        const player = one<Player>('player', playerId)
        const game = gameId ? one<Game>('game', gameId) : undefined
        const warningAt = latestWarning.get(playerId)?.warned
        return {
            blocked:
                player?.status === 'banned' ||
                (player?.status === 'suspended' && (player.suspendedUntil ?? Infinity) > now),
            restrictions: player?.restrictions ?? [],
            gameBlocked: !!game && ['unpublished', 'disabled', 'removed'].includes(game.status),
            ...(typeof warningAt === 'number' && { warningAt }),
        }
    }
    function logPage(before = Number.MAX_SAFE_INTEGER, now = Date.now()) {
        const rows = db
            .prepare(
                "SELECT rowid, payload FROM records WHERE kind='log' AND rowid<? AND at>=? ORDER BY rowid DESC LIMIT 1001",
            )
            .all(before, now - 14 * day)
        const more = rows.length > 1000
        if (more) rows.pop()
        return {
            logs: rows.map((row) => JSON.parse(String(row.payload)) as LogEntry),
            logCursor: more ? Number(rows.at(-1)!.rowid) : undefined,
        }
    }
    // Page console activity by append order. Decisions always accompany their targets.
    function auditPage(before = Number.MAX_SAFE_INTEGER) {
        const rows = db
            .prepare(`SELECT rowid,payload FROM audit WHERE json_extract(payload,'$.targetType')='console'
                AND rowid<? ORDER BY rowid DESC LIMIT 501`)
            .all(before)
        const more = rows.length > 500
        if (more) rows.pop()
        return {
            audit: rows.map((row) => JSON.parse(String(row.payload)) as AuditEntry),
            auditCursor: more ? Number(rows.at(-1)!.rowid) : undefined,
        }
    }
    function auditSnapshot() {
        const page = auditPage()
        const decisions = db
            .prepare(`SELECT payload FROM audit WHERE json_extract(payload,'$.targetType') IN ('game','player')
                ORDER BY rowid DESC`)
            .all()
            .map((row) => JSON.parse(String(row.payload)) as AuditEntry)
        return { ...page, audit: [...page.audit, ...decisions].sort((a, b) => b.at - a.at) }
    }
    function serverWindow(now: number): Server[] {
        const rates = new Map(frameRates.all(now - 30_000, now).map((row) => [String(row.server), Number(row.fps)]))
        return db
            .prepare("SELECT at,payload FROM records WHERE kind='server'")
            .all()
            .map((row) => {
                const server: Server = JSON.parse(String(row.payload))
                if (now - Number(row.at) > 30_000 || server.status === 'offline')
                    return { ...server, status: 'offline', players: 0, matches: 0, sessions: 0 }
                const fps = rates.get(server.id)
                return fps === undefined ? server : { ...server, fps }
            })
    }
    function load(now: number) {
        const games = all<Game>('game')
        const previous = new Map<string, Game['status'][]>()
        for (const game of games) {
            const statuses = one<Game['status'][]>('previous', game.id)
            if (statuses?.length) previous.set(game.id, statuses)
        }
        const history = all<Sample>('sample', 17281)
            .reverse()
            .filter((sample) => sample.at >= now - day && sample.at <= now)
        const servers = serverWindow(now)
        return {
            games,
            previous,
            players: all<Player>('player'),
            reports: all<Report>('report'),
            generations: withSpans(
                all<Generation>('generation')
                    .filter((run) => run.at >= now - 30 * day)
                    .map((run) => applyRetention(run, now)),
                now - 14 * day,
            ),
            ...logPage(undefined, now),
            servers,
            history,
            alertRules: one<AlertRules>('config', 'alerts') ?? defaultRules,
            ...auditSnapshot(),
        }
    }
    function appendAudit(entry: AuditEntry) {
        append.run(entry.traceId, entry.at, JSON.stringify(entry))
    }
    function auditScope(staff: Pick<Snapshot, 'actor' | 'role'>, targetId: string, at: number) {
        appendAudit({
            actor: staff.actor,
            at,
            traceId: randomUUID(),
            targetType: 'console',
            targetId,
            action: 'read',
            reason: `Opened ${environment} view as ${staff.role}`,
            before: '',
            after: '',
            success: true,
        })
    }
    function auditLogRead(staff: Pick<Snapshot, 'actor' | 'role'>, targetId: 'logs' | 'stream' | 'audit', at: number) {
        appendAudit({
            actor: staff.actor,
            at,
            traceId: randomUUID(),
            targetType: 'console',
            targetId,
            action: 'read',
            reason: `Opened ${environment} ${targetId === 'stream' ? 'live log stream' : targetId === 'audit' ? 'audit history' : 'archived logs'} as ${staff.role}`,
            before: '',
            after: '',
            success: true,
        })
    }
    function persist(state: ReturnType<typeof load>, entries: AuditEntry[], now: number) {
        for (const entry of entries.toReversed()) {
            appendAudit(entry)
            if (!entry.success) continue
            if (entry.action === 'configure-alerts') save('config', 'alerts', now, state.alertRules)
            if (entry.targetType === 'player' || entry.targetType === 'game') {
                const target = (entry.targetType === 'player' ? state.players : state.games).find(
                    (item) => item.id === entry.targetId,
                )
                if (!target) throw Error('Unknown target')
                save(entry.targetType, target.id, now, target)
                if (entry.targetType === 'game') save('previous', target.id, now, state.previous.get(target.id) ?? [])
            }
        }
        for (const report of state.reports) if (report.status === 'resolved') save('report', report.id, now, report)
    }
    return {
        environment,
        ingest,
        load,
        persist,
        expire,
        transaction,
        policy,
        logPage,
        auditPage,
        auditScope,
        auditLogRead,
        logs: () => logPage().logs,
        close: () => db.close(),
    }
}
export type Store = ReturnType<typeof openStore>
