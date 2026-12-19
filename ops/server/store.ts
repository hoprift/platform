import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { Snapshot, Game, Player, Report, LogEntry, Server, Generation, Sample, AuditEntry } from '../contracts.ts'
import { defaultRules, type AlertRules } from '../alerts.ts'
import { batchSchema } from './schema.ts'

const day = 86_400_000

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
        CREATE TABLE IF NOT EXISTS audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, payload TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS audit_at ON audit (at DESC);
        CREATE INDEX IF NOT EXISTS policy_warnings ON audit (json_extract(payload,'$.targetId'),at DESC)
            WHERE json_extract(payload,'$.targetType')='player' AND json_extract(payload,'$.action')='warn'
                AND json_extract(payload,'$.success')=1;
        CREATE TRIGGER IF NOT EXISTS immutable BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT,'immutable audit'); END;
        CREATE TRIGGER IF NOT EXISTS retained BEFORE DELETE ON audit WHEN OLD.at > (unixepoch() - 365*86400)*1000
            BEGIN SELECT RAISE(ABORT,'audit retention'); END;
    `)
    const write = db.prepare(
        'INSERT INTO records VALUES (?,?,?,?) ON CONFLICT(kind,id) DO UPDATE SET at=excluded.at,payload=excluded.payload WHERE excluded.at>=records.at',
    )
    const get = db.prepare('SELECT payload FROM records WHERE kind=? AND id=?')
    const select = db.prepare('SELECT payload FROM records WHERE kind=? ORDER BY at DESC LIMIT ?')
    const append = db.prepare('INSERT INTO audit VALUES (?,?,?)')
    const prune = db.prepare('DELETE FROM records WHERE kind=? AND at<?')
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
            for (const game of batch.games ?? []) {
                const prior = one<Game>('game', game.id)
                // Catalog updates must never undo a sanction or transfer ownership.
                if (prior && prior.creatorId !== game.creatorId) throw Error('Game creator changed')
                const stack = one<string[]>('previous', game.id)
                const status = stack?.length && prior ? prior.status : game.status
                const revision = prior && prior.status === status ? prior.revision : randomUUID()
                save('game', game.id, now, { ...game, status, revision })
            }
            for (const report of batch.reports ?? []) {
                if (!one('report', report.id)) save('report', report.id, now, { ...report, status: 'open' })
            }
            for (const server of batch.servers ?? []) save('server', server.id, now, server)
            for (const sample of batch.history ?? []) save('sample', String(sample.at), sample.at, sample)
            for (const log of batch.logs ?? [])
                save('log', log.spanId ? log.traceId + '/' + log.spanId + '/' + log.at : randomUUID(), log.at, log)
            for (const run of batch.generations ?? []) save('generation', run.traceId, run.at, run)
        })
    }
    function expire(now = Date.now()) {
        transaction(() => {
            prune.run('log', now - 14 * day)
            prune.run('sample', now - 14 * day)
            prune.run('generation', now - 30 * day)
            db.prepare(
                "UPDATE records SET payload=json_remove(payload,'$.prompt','$.response') WHERE kind='generation' AND at<? AND (json_type(payload,'$.prompt') IS NOT NULL OR json_type(payload,'$.response') IS NOT NULL)",
            ).run(now - 7 * day)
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
    function logPage(before = Number.MAX_SAFE_INTEGER) {
        const rows = db
            .prepare("SELECT rowid, payload FROM records WHERE kind='log' AND rowid<? ORDER BY rowid DESC LIMIT 1001")
            .all(before)
        const more = rows.length > 1000
        if (more) rows.pop()
        return {
            logs: rows.map((row) => JSON.parse(String(row.payload)) as LogEntry),
            logCursor: more ? Number(rows.at(-1)!.rowid) : undefined,
        }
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
        const servers: Server[] = db
            .prepare("SELECT at,payload FROM records WHERE kind='server'")
            .all()
            .map((row) => {
                const server: Server = JSON.parse(String(row.payload))
                if (now - Number(row.at) > 30_000 || server.status === 'offline')
                    return { ...server, status: 'offline', players: 0, matches: 0, sessions: 0 }
                return server
            })
        return {
            games,
            previous,
            players: all<Player>('player'),
            reports: all<Report>('report'),
            generations: all<Generation>('generation'),
            ...logPage(),
            servers,
            history,
            alertRules: one<AlertRules>('config', 'alerts') ?? defaultRules,
            audit: db
                .prepare('SELECT payload FROM audit ORDER BY at DESC,rowid DESC')
                .all()
                .map((row) => JSON.parse(String(row.payload)) as AuditEntry),
        }
    }
    function persist(state: ReturnType<typeof load>, entries: AuditEntry[], now: number) {
        for (const entry of entries.toReversed()) {
            append.run(entry.traceId, entry.at, JSON.stringify(entry))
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
        logs: () => logPage().logs,
        close: () => db.close(),
    }
}
export type Store = ReturnType<typeof openStore>
