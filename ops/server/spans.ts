import type { DatabaseSync } from 'node:sqlite'
import type { Generation, LogEntry, Operation } from '../contracts.ts'

// Only the tool emitters timestamp spans at completion. Kern's request middleware
// timestamps the start instead, and requested.* markers are not calls.
const toolSpans = `kind='log' AND json_extract(payload,'$.service') IN ('Forma','Kern')
    AND json_extract(payload,'$.spanId') IS NOT NULL AND json_extract(payload,'$.durationMs') IS NOT NULL
    AND (json_extract(payload,'$.message') GLOB 'http.?*'
        OR json_extract(payload,'$.message') GLOB 'function.?*'
        OR json_extract(payload,'$.message') GLOB 'mcp.?*')`

function operation(run: Generation, log: LogEntry): Operation | undefined {
    const { service, spanId, durationMs, statusCode, parentSpanId } = log
    if (!spanId || durationMs === undefined || (service !== 'Forma' && service !== 'Kern')) return
    if (
        (log.gameId && log.gameId !== run.gameId) ||
        (log.playerId && log.playerId !== run.playerId) ||
        (log.sessionId && log.sessionId !== run.sessionId)
    )
        return
    const startMs = log.at - run.at - durationMs
    if (startMs < 0 || startMs > run.durationMs) return
    const timeout = log.timeout || statusCode === 408 || statusCode === 504
    const failed = timeout || log.level === 'error' || log.exception || (statusCode ?? 0) >= 400
    return {
        source: 'span',
        id: spanId,
        parentSpanId,
        service,
        name: log.message,
        startMs,
        durationMs,
        status: statusCode === 499 ? 'cancelled' : failed ? 'failed' : 'success',
        retry: log.retry === true,
        ...(timeout && { error: { category: 'timeout', code: 'TIMEOUT' } as const }),
        // These spans carry no additional usage. The original generation remains
        // the sole source of accounting and model information.
        input: '',
        output: '',
        inputTokens: 0,
        outputTokens: 0,
        cachedTokens: 0,
        reasoningTokens: 0,
        costUsd: 0,
    }
}

function timing(op: Operation) {
    return JSON.stringify([op.service, op.name, op.startMs, op.durationMs])
}

function merge(run: Generation, spans: Operation[]) {
    const ids = new Set(run.operations.map((op) => op.id))
    // Some generations use local step IDs. Match those copies one-for-one so
    // concurrent calls with identical names and timings remain distinct.
    const reported = new Set(spans.map((op) => op.id))
    const copies = Map.groupBy(
        run.operations.filter((op) => !op.id || !reported.has(op.id)),
        timing,
    )
    for (const span of spans) {
        if (ids.has(span.id)) continue
        ids.add(span.id)
        if (copies.get(timing(span))?.pop()) continue
        run.operations.push(span)
    }
    run.operations.sort((a, b) => a.startMs - b.startMs)
}

export function spanReader(db: DatabaseSync) {
    db.exec(`CREATE INDEX IF NOT EXISTS tool_spans ON records(json_extract(payload,'$.traceId'),at) WHERE ${toolSpans}`)
    const read = db.prepare(`SELECT payload FROM records INDEXED BY tool_spans WHERE ${toolSpans}
        AND json_extract(payload,'$.traceId') IN (SELECT value FROM json_each(?)) AND at>=?`)
    // Enrich only the freshly decoded snapshot. Late logs, expiry and newly
    // ambiguous request IDs must all take effect on the next read.
    return (runs: Generation[], since: number) => {
        const owners = new Map<string, Generation | null>()
        for (const run of runs) {
            for (const id of new Set([run.traceId, run.requestTraceId])) {
                if (id) owners.set(id, owners.has(id) ? null : run)
            }
        }
        const keys = Array.from(owners.keys()).filter((id) => owners.get(id))
        const additions = new Map<Generation, Operation[]>()
        for (const row of read.iterate(JSON.stringify(keys), since)) {
            const log: LogEntry = JSON.parse(String(row.payload))
            const run = owners.get(log.traceId)
            if (!run) continue
            const op = operation(run, log)
            if (!op) continue
            const spans = additions.get(run) ?? []
            spans.push(op)
            additions.set(run, spans)
        }
        for (const [run, spans] of additions) merge(run, spans)
        return runs
    }
}
