import assert from 'node:assert/strict'
import test from 'node:test'
import type { Generation, LogEntry } from '../contracts.ts'
import { openStore } from '../server/store.ts'

const at = Date.now() - 5000
const run: Generation = {
    gameId: 'arena',
    playerId: 'p-1',
    sessionId: 's-1',
    traceId: 'attempt',
    requestTraceId: 'request',
    at,
    durationMs: 2000,
    model: 'planner',
    config: '{}',
    charged: 42,
    status: 'success',
    operations: [],
}
const log: LogEntry = {
    at: at + 50,
    traceId: 'request',
    spanId: 'span',
    durationMs: 20,
    service: 'Forma',
    message: 'function.render',
    level: 'info',
}

test('retained tool spans enrich snapshots independent of arrival order and log paging', (t) => {
    const db = openStore(':memory:', 'staging')
    t.after(() => db.close())
    db.ingest({
        logs: [
            { ...log, parentSpanId: 'parent', statusCode: 504, retry: true, details: 'restricted' },
            { ...log, spanId: 'parent', message: 'http.forma', durationMs: 50 },
        ],
    })
    db.ingest({ generations: [run] })
    db.ingest({
        logs: [
            {
                ...log,
                traceId: 'attempt',
                service: 'Kern',
                message: 'mcp.game_generate',
                spanId: 'tool',
                durationMs: 0,
            },
        ],
    })
    db.ingest({ logs: Array.from({ length: 1000 }, () => ({ ...log, spanId: undefined, message: 'requested.tree' })) })
    const data = db.load(at + 5000)
    assert(data.logCursor)
    assert(data.logs.every((entry) => !entry.spanId))
    const saved = data.generations[0]
    assert.equal(saved.charged, 42)
    assert.deepEqual(
        saved.operations.map((op) => [op.name, op.startMs, op.durationMs]),
        [
            ['http.forma', 0, 50],
            ['function.render', 30, 20],
            ['mcp.game_generate', 50, 0],
        ],
    )
    const child = saved.operations[1]
    assert.equal(child.parentSpanId, 'parent')
    assert.equal(child.dependsOn, undefined)
    assert.equal(child.retry, true)
    assert.equal(child.status, 'failed')
    assert.equal(child.error?.category, 'timeout')
    assert(!JSON.stringify(saved).includes('restricted'))
    assert(saved.operations.every((op) => op.source === 'span' && !op.costUsd && !op.inputTokens && !op.outputTokens))
    assert.deepEqual(db.load(at + 5000).generations[0], saved)
    assert.deepEqual(db.load(at + 15 * 86_400_000).generations[0].operations, [])
})

test('ignore incompatible or ambiguous traces, markers, incomplete timing and request middleware', (t) => {
    const db = openStore(':memory:', 'staging')
    t.after(() => db.close())
    const invalid = [
        { gameId: 'other' },
        { playerId: 'other' },
        { sessionId: 'other' },
        { traceId: 'other' },
        { service: 'Studio' },
        { durationMs: undefined },
        { spanId: undefined },
        { at: at + 10 },
        { at: at + 3000 },
        { message: 'requested.tree' },
        { message: 'studio.request', service: 'Kern' },
    ]
    db.ingest({ generations: [run], logs: invalid.map((fields, i) => ({ ...log, spanId: 's' + i, ...fields })) })
    assert.deepEqual(db.load(at + 5000).generations, [run])
    db.ingest({ logs: [log] })
    assert.equal(db.load(at + 5000).generations[0].operations.length, 1)
    db.ingest({ generations: [{ ...run, traceId: 'second' }] })
    assert(db.load(at + 5000).generations.every((g) => !g.operations.length))
})

test('preserve priced local steps, deduplicate span IDs and keep concurrent identical calls', (t) => {
    const db = openStore(':memory:', 'staging')
    t.after(() => db.close())
    const op = {
        service: 'Forma',
        name: log.message,
        status: 'success',
        startMs: 30,
        durationMs: 20,
        retry: false,
        input: '',
        output: '',
        costUsd: 1,
        inputTokens: 10,
        outputTokens: 2,
        cachedTokens: 0,
        reasoningTokens: 0,
    }
    const operations = [
        { ...op, id: 'span' },
        { ...op, id: 'local' },
    ]
    db.ingest({
        generations: [{ ...run, operations }],
        logs: [log, { ...log, at: at + 51 }, { ...log, spanId: 'copy' }, { ...log, spanId: 'concurrent' }],
    })
    const result = db.load(at + 5000).generations[0].operations
    assert.deepEqual(result.slice(0, 2), operations)
    assert.equal(result.length, 3)
    assert.equal(
        result.reduce((sum, o) => sum + o.costUsd, 0),
        2,
    )
})
