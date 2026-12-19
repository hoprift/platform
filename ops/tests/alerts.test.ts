import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultRules, serverAlerts, validRules } from '../alerts.ts'
import { fixtures } from '../server/fixtures.ts'
import { monitor } from '../server/telemetry.ts'

test('alert rules require exactly three switches and positive integer thresholds', () => {
    assert(validRules(defaultRules))
    const { pingMs, ...partial } = defaultRules
    for (const invalid of [null, [], partial, { ...partial, extra: pingMs }, { ...defaultRules, extra: 'untrusted' }])
        assert(!validRules(invalid))
    for (const key of ['outage', 'performance', 'abnormalActivity'])
        assert(!validRules({ ...defaultRules, [key]: 'false' }))
    for (const key of ['pingMs', 'disconnects'])
        for (const value of [0, -1, 0.1, '12', null, true, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1])
            assert(!validRules({ ...defaultRules, [key]: value }))
})

test('the bell groups simultaneous alerts, respects independent switches and ignores offline readings', () => {
    const now = Date.UTC(2026, 11, 19, 12)
    const { servers } = monitor(fixtures(now).games, now)(now)
    assert.deepEqual(
        serverAlerts(servers, defaultRules).map((a) => a.server.id),
        ['riptide-2'],
    )
    const rules = { ...defaultRules, pingMs: 120, disconnects: 20 }
    const server = { ...servers[0], pingMs: 120, disconnects: 20 }
    assert.deepEqual(serverAlerts([server], rules), [
        { server, outage: false, degraded: false, highPing: true, abnormal: true },
    ])
    assert.deepEqual(serverAlerts([{ ...server, pingMs: 119, disconnects: 19 }], rules), [])
    const degraded = { ...server, status: 'degraded' as const }
    assert.deepEqual(serverAlerts([degraded], { ...rules, performance: false }), [
        { server: degraded, outage: false, degraded: false, highPing: false, abnormal: true },
    ])
    assert.deepEqual(serverAlerts([degraded], { ...rules, abnormalActivity: false }), [
        { server: degraded, outage: false, degraded: true, highPing: true, abnormal: false },
    ])
    const offline = { ...server, status: 'offline' as const }
    assert.deepEqual(serverAlerts([offline], rules), [
        { server: offline, outage: true, degraded: false, highPing: false, abnormal: false },
    ])
    assert.deepEqual(serverAlerts([offline], { ...rules, outage: false }), [])
    assert.deepEqual(serverAlerts([], rules), [])
})
