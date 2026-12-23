import assert from 'node:assert/strict'
import test from 'node:test'
import { fixtures } from '../server/fixtures.ts'
import { monitor } from '../server/telemetry.ts'

test('only running instances accrue uptime across restores and five-minute samples', () => {
    const start = Date.UTC(2026, 11, 19, 12)
    const { games } = fixtures(start)
    const forge = games.find((game) => game.id === 'forge')!
    const metrics = monitor(games, start)
    function uptimes(elapsed: number) {
        return Object.fromEntries(metrics(start + elapsed).servers.map((server) => [server.id, server.uptimeSeconds]))
    }

    const initial = uptimes(0)
    assert.equal(initial['forge-1'], undefined)
    forge.status = 'published'
    const restored = uptimes(1000)
    assert.equal(restored['forge-1'], 0)
    assert.equal(restored['forge-2'], 0)
    assert.equal(uptimes(306_000)['forge-1'], 305)

    forge.status = 'disabled'
    assert.equal(uptimes(310_000)['forge-1'], undefined)
    forge.status = 'published'
    const restarted = uptimes(640_000)
    assert.equal(restarted['forge-1'], 0)
    assert.equal(restarted['forge-2'], 0)
    const later = uptimes(645_000)
    assert.equal(later['forge-2'], 5)
    assert.equal(later['apex-1'], initial['apex-1'] + 645)
})
