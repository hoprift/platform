import assert from 'node:assert/strict'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import test from 'node:test'
import type { LogEntry } from '../contracts.ts'
import { batchSchema } from '../server/schema.ts'
import { createEmitter } from '../integrations/emitter.mjs'

const env = { OPS_INGEST_URL: 'https://ops.example/api/ops/ingest', OPS_INGEST_TOKEN: 'test-credential' }

function capture() {
    const batches: LogEntry[][] = []
    const requests: Request[] = []
    const fetch: typeof globalThis.fetch = async (input, init) => {
        const request = new Request(input, init)
        requests.push(request)
        const batch = await request.json()
        batchSchema.parse(batch)
        batches.push(batch.logs)
        return new Response(null, { status: 204 })
    }
    return { batches, requests, options: { env, fetch } }
}

test('services propagate W3C trace context and emit only safe event fields', async () => {
    const { batches, requests, options } = capture()
    const ids = { gameId: 'game-1', playerId: 'p_4', sessionId: 's-2' }
    let traceparent = '00-0123456789abcdef0123456789abcdef-0123456789abcdef-00'
    const names = ['Platform', 'Game server', 'Forma', 'Kern', 'Custom-service']
    for (const service of names) {
        const ops = createEmitter(service, options)
        const context = { ...ids, traceparent, retry: true, prompt: 'private', details: 'private' }
        const span = ops.start('scene.build', context)
        assert.equal(span.traceparent, `00-${traceparent.split('-')[1]}-${span.spanId}-00`)
        span.end({ statusCode: 504, error: new Error('private') })
        span.end({ statusCode: 200 })
        await ops.flush()
        const log = batches.at(-1)![0]
        assert.deepEqual(log, {
            ...ids,
            service,
            at: log.at,
            level: 'error',
            message: 'scene.build',
            traceId: span.traceId,
            spanId: span.spanId,
            parentSpanId: traceparent.split('-')[2],
            statusCode: 504,
            durationMs: log.durationMs,
            retry: true,
            timeout: true,
            exception: { type: 'Error', message: 'Operation timed out' },
        })
        assert(Number.isSafeInteger(log.at) && log.durationMs! >= 0)
        traceparent = span.traceparent
    }
    assert.equal(batches.flat().length, names.length)
    for (const request of requests) {
        assert.equal(request.url, env.OPS_INGEST_URL)
        assert.equal(request.method, 'POST')
        assert.equal(request.headers.get('authorization'), 'Bearer test-credential')
        assert.equal(request.redirect, 'error')
    }
})

test('HTTP completion, disconnects, invalid context and sensitive inputs', async () => {
    const { batches, options } = capture()
    const ops = createEmitter('Platform', options)
    const req = new IncomingMessage(new Socket())
    req.url = '/?ticket=private'
    req.headers.authorization = 'Bearer private'
    req.headers.traceparent = '00-00000000000000000000000000000000-0123456789abcdef-01'
    const res = new ServerResponse(req)
    const span = ops.observe(req, res)
    assert.match(span.traceId, /^[0-9a-f]{32}$/)
    assert.notEqual(span.traceId, '0'.repeat(32))
    assert.equal(span.parentSpanId, undefined)
    res.statusCode = 201
    res.emit('finish')
    res.emit('close')
    const disconnected = new ServerResponse(req)
    ops.observe(req, disconnected)
    disconnected.emit('close')
    ops.log('token=private')
    ops.log('server.ready', { playerId: 'private@example.com', error: new DOMException('private', 'TimeoutError') })
    await ops.flush()
    const logs = batches.flat()
    assert.equal(ops.dropped, 1)
    assert.deepEqual(
        logs.map((log) => [log.statusCode, log.level, log.timeout]),
        [
            [201, 'info', false],
            [499, 'warn', false],
            [undefined, 'error', true],
        ],
    )
    assert.deepEqual(logs[2].exception, { type: 'TimeoutError', message: 'Operation timed out' })
    assert(!JSON.stringify(logs).includes('private'))
})

test('bounded, single-flight delivery retries transient failures and drops rejected batches', async () => {
    const attempts: string[] = []
    const ops = createEmitter('Kern', {
        env,
        fetch: async (_input, init) => {
            attempts.push(String(init!.body))
            assert(init!.signal instanceof AbortSignal)
            if (attempts.length === 1) throw new DOMException('unavailable', 'TimeoutError')
            return new Response(null, { status: attempts.length === 2 ? 204 : 400 })
        },
    })
    for (let i = 0; i < 510; i++) ops.log('job.started')
    assert.equal(ops.dropped, 10)
    await Promise.all([ops.flush(), ops.flush()])
    assert.equal(attempts.length, 11)
    assert.equal(attempts[0], attempts[1])
    assert.equal(ops.dropped, 460)
})

test('missing credentials and unsafe destinations never send events', async () => {
    const { requests, options } = capture()
    for (const config of [{}, { ...env, OPS_INGEST_TOKEN: '' }, { ...env, OPS_INGEST_URL: 'http://ops.example' }]) {
        const ops = createEmitter('Platform', { ...options, env: config })
        assert.equal(ops.enabled, false)
        ops.log('server.ready')
        await ops.flush()
    }
    assert.equal(requests.length, 0)
})

test('background delivery batches events without an explicit flush', async () => {
    const { batches, options } = capture()
    const received = Promise.withResolvers<void>()
    const ops = createEmitter('Forma', {
        env,
        async fetch(input, init) {
            const response = await options.fetch(input, init)
            received.resolve()
            return response
        },
    })
    ops.log('job.started')
    ops.log('job.finished')
    const timeout = setTimeout(() => received.reject(new Error('Delivery did not run')), 3000)
    try {
        await received.promise
        assert.deepEqual(
            batches.map((logs) => logs.map((log) => log.message)),
            [['job.started', 'job.finished']],
        )
    } finally {
        clearTimeout(timeout)
    }
})
