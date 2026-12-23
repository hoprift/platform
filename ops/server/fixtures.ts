import { randomUUID } from 'node:crypto'
import type { AuditEntry, Game, Generation, Operation, Player, Report } from '../contracts.ts'

const minute = 60_000
const day = 1440 * minute

// Each game has a distinct creation history. No client-side game registry is required.
const catalog: [string, string, string?, string?, Game['status']?][] = [
    ['apex', 'Apex Rush'],
    ['riptide', 'Riptide'],
    ['castaway', 'Castaway'],
    ['neon', 'Neon Drift', 'p-1001', 'a city circuit with neon tunnels'],
    ['orbit', 'Orbit Breakers', 'p-1002', 'a zero gravity arena with orbiting shields'],
    ['hollow', 'Hollow Grove', 'p-1003', 'a forest maze with moving roots'],
    ['summit', 'Summit Run', 'p-1001', 'a mountain pass with timed jumps'],
    ['reef', 'Reef Runner', 'p-1004', 'a coral reef with a submarine', 'draft'],
    ['forge', 'Skyforge', 'p-1005', 'a floating forge with wind turbines', 'unpublished'],
]

function operation(
    service: Operation['service'],
    name: string,
    startMs: number,
    durationMs: number,
    input: string,
    output: string,
    status: Operation['status'],
    scale: number,
    retry: boolean,
): Operation {
    const inputTokens = scale * 121
    const outputTokens = scale * (status === 'success' ? 43 : 7)
    const cachedTokens = scale * 33
    const reasoningTokens = scale * 3
    const costUsd = ((inputTokens - cachedTokens) * 2 + cachedTokens * 0.5 + outputTokens * 8) / 1e6
    return {
        service,
        name,
        startMs,
        durationMs,
        status,
        input,
        output,
        retry,
        inputTokens,
        outputTokens,
        cachedTokens,
        reasoningTokens,
        costUsd,
    }
}

function generation(game: Game, scene: string, index: number, at: number): Generation {
    const status = index % 11 === 3 ? 'cancelled' : index % 7 === 1 ? 'failed' : 'success'
    const retry = index % 5 === 0
    const scale = 8 + ((index * 17) % 31)
    const release = index < 12 ? 'Studio 2.7' : 'Studio 2.6'
    const prompt =
        ['Add a checkpoint to ', 'Rebalance collisions in ', 'Change lighting in ', 'Build '][Math.floor(index / 6)] +
        scene +
        '.'
    const operations: Operation[] = []
    let durationMs = 0
    function step(
        service: Operation['service'],
        name: string,
        input: string,
        output: string,
        ms: number,
        result: Operation['status'],
        weight: number,
        retried = false,
    ) {
        const previous = operations.at(-1)?.id
        operations.push({
            ...operation(service, name, durationMs, ms, input, output, result, weight, retried),
            id: 'step-' + (operations.length + 1),
            dependsOn: previous ? [previous] : [],
        })
        durationMs += ms
    }
    step('Studio', 'plan.edit', prompt, 'Scene plan prepared', 410 + 83 * scale, 'success', scale)
    if (retry) {
        step('Forma', 'scene.build', scene, 'Asset request timed out', 5000, 'failed', scale)
        operations.at(-1)!.error = { category: 'timeout', code: 'ASSET_TIMEOUT' }
    }
    step(
        'Forma',
        'scene.build',
        scene,
        'Updated terrain mesh and materials',
        850 + 117 * scale,
        'success',
        scale * 2,
        retry,
    )
    if (status === 'success') {
        operations.at(-1)!.changes = [
            { kind: 'asset', id: 'terrain.mesh', action: 'modified' },
            { kind: 'asset', id: 'terrain.old-material', action: 'removed' },
            { kind: 'component', id: 'checkpoint', action: 'created' },
        ]
    }
    if (retry && index % 2 === 0) {
        operations.at(-1)!.fallback = { strategy: 'secondary_provider', reason: 'ASSET_TIMEOUT' }
    }
    const response = {
        success: 'Simulation passed',
        failed: 'Spawn intersects terrain',
        cancelled: 'Cancelled by creator',
    }[status]
    step('Kern', 'simulation.validate', 'Validate spawn and collisions', response, 340 + 47 * scale, status, scale)
    if (status === 'failed') {
        operations.at(-1)!.error = { category: 'validation', code: 'SPAWN_INTERSECTS_TERRAIN' }
    }
    return {
        at,
        gameId: game.id,
        playerId: game.creatorId!,
        traceId: 'tr-' + (84010 - index),
        sessionId: 's-' + game.id + '-' + Math.floor(index / 12),
        request: { kind: 'forma', imageCount: 0 },
        prompt,
        response,
        operations,
        durationMs,
        status,
        version: status === 'success' ? 'v' + (24 - index) : undefined,
        model: index % 4 < 2 ? 'Atlas 3' : 'Atlas 3 Mini',
        release,
        config: 'temperature 0.4 · ' + release,
        charged: status === 'success' ? scale * 3 : 0,
    }
}

export function fixtures(now: number) {
    const ago = (minutes: number) => now - minutes * minute
    const games: Game[] = catalog.map(([id, name, creatorId, , status = 'published'], i) => ({
        id,
        revision: randomUUID(),
        name,
        creatorId,
        status,
        createdAt: now - (220 - 19 * i) * day,
        plays: status === 'draft' ? 0 : Math.round(2_310_000 / (i + 1) ** 2),
        avgMinutes: status === 'draft' ? 0 : 19 - i,
        deployments:
            status === 'draft'
                ? []
                : [0, 1, 2].map((j) => ({ at: ago(40 + i * 120 + 4800 * j), version: `1.${13 - i}.${7 - j}` })),
    }))
    const creations = games.filter((game) => game.creatorId)
    const generations = Array.from({ length: 4 * creations.length }, (_, i) => {
        const game = creations[i % creations.length]
        const scene = catalog.find(([id]) => id === game.id)![3]!
        return generation(game, scene, i, ago(2 + 17 * i * (i + 1)))
    })
    const players: Player[] = [
        'NovaRay',
        'EmberFox',
        'OrbitKai',
        'PixelPilot',
        'MistWalker',
        'LunaVale',
        'CosmoJet',
        'Yuki',
        'Koda',
        'MapleSky',
        'RiverRune',
        'Echo',
    ].map((name, i, names) => {
        const id = 'p-' + (1001 + i)
        const transactions = generations
            .filter((g) => g.playerId === id && g.charged > 0)
            .map((g) => ({ at: g.at, amount: -g.charged, description: 'Generation ' + g.traceId }))
        transactions.push({ at: now - 14 * day, amount: 2000, description: 'Monthly allocation' })
        return {
            id,
            revision: randomUUID(),
            name,
            email: name.toLowerCase() + '@example.test',
            status: 'active',
            restrictions: [],
            registeredAt: now - (298 - i * 12) * day,
            lastActive: ago(1 + i * i * 8),
            plan: i % 3 === 0 ? 'Pro' : 'Free',
            subscription: i % 3 === 0 ? 'Active' : 'None',
            balance: transactions.reduce((sum, tx) => sum + tx.amount, 0),
            transactions,
            friends: [1, names.length - 1].map((n) => 'p-' + (1001 + ((i + n) % names.length))),
            matches: [0, 1, 2].map((j) => ({
                gameId: games[(i + j) % 7].id,
                at: ago(900 + i * i * 8 + 300 * j),
                result: (j + i) % 2 ? 'Loss' : 'Win',
                minutes: 8 + i + 2 * j,
            })),
        }
    })
    const reports: Report[] = [
        {
            id: 'rep-31',
            at: ago(7),
            targetType: 'player',
            targetId: 'p-1001',
            status: 'open',
            reason: 'Abusive chat',
            evidence: 'Party chat flagged twice during match m-8021.',
        },
        {
            id: 'rep-30',
            at: ago(34),
            targetType: 'game',
            targetId: 'orbit',
            status: 'open',
            reason: 'Inappropriate content',
            evidence: 'Player submitted a report about the spawn area in version 1.9.7.',
        },
        {
            id: 'rep-29',
            at: ago(68),
            targetType: 'player',
            targetId: 'p-1003',
            status: 'open',
            reason: 'Spam',
            evidence: 'Repeated identical party invitations to six players in 30 seconds.',
        },
    ]
    const audit: AuditEntry[] = [
        {
            at: ago(128),
            actor: 'Riley Chen',
            targetType: 'player',
            targetId: 'p-1001',
            action: 'warn',
            reason: 'Repeated personal attacks in chat.',
            before: 'active',
            after: 'active',
            success: true,
            traceId: 'req-9300',
        },
        {
            at: ago(670),
            actor: 'Alex Morgan',
            targetType: 'game',
            targetId: 'forge',
            action: 'unpublish',
            reason: 'Removed from catalog pending asset review.',
            before: 'published',
            after: 'unpublished',
            success: true,
            traceId: 'req-9298',
        },
    ]
    return { games, players, generations, audit, reports }
}
