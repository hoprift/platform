import { z } from 'zod'
import type { Game, Generation, LogEntry, Player, Report, Sample, Server } from '../contracts.ts'

const value = z.number().nonnegative()
const count = value.int()
const pct = value.max(100)
// Match credential prefixes at segment boundaries so IDs like "task-1" remain valid.
const credentialPrefix = /(?:^|[^a-z0-9])(?:sk-|ghp_|github_pat_|eyJ|AKIA)/i
const noCredential = (value: string) =>
    !credentialPrefix.test(value) &&
    !/(?:password|passwd|secret|token|authorization|cookie|credential|(?:api|private|access)[_.-]?key|bearer)/i.test(
        value,
    )
const id = z.string().regex(/^[A-Za-z0-9._~-]{1,160}$/)
const noCredentialPrefix = (value: string) => !credentialPrefix.test(value)
const telemetryId = id.refine(noCredentialPrefix)
const diagnosticId = id.refine(noCredential)
// Studio allows Unicode project IDs, but never path segments.
const gameId = z
    .string()
    .min(1)
    .max(1024)
    .refine(
        (value) =>
            value.trim().length > 0 &&
            value !== '.' &&
            value !== '..' &&
            !/[\\/\p{Cc}]/u.test(value) &&
            [...value].length <= 512,
    )
const text = z.string().trim().min(1).max(256)
const limited = z.string().max(8000)
const timestamp = count.max(8_640_000_000_000_000)
const outcome = z.enum(['success', 'cancelled', 'failed'])
const safe = (s: string) =>
    s.replace(
        /\b(?:bearer\s+\S+|[\w-]*(?:password|pwd|token|secret|authorization|cookie|ticket|prompt|player|session|signature|(?:api|private|access)[_-]?key)["']?\s*[:=]\s*[^\n]*|\S+@\S+)/gi,
        '[redacted]',
    )

// For structured settings preserve useful siblings even when credentials are nested.
// In free text a credential may span multiple lines, so discard the entire setting.
const sensitiveKey =
    /(?:password|passwd|pwd|token(?!s\b)|secret|authorization|cookie|credential|signature|(?:api|private|access|signing)[_ -]?key|\bkey\b|\bauth\b|session|ticket|player)/i
const sensitiveSetting = (key: string) => sensitiveKey.test(key) || /prompt/i.test(key)
function scrubText(raw: string) {
    if (credentialPrefix.test(raw) || /-----BEGIN [\w ]*PRIVATE KEY-----/.test(raw)) return '[redacted]'
    for (const match of raw.matchAll(/\b([\w-]+(?: key)?)["']?\s*[:=]/gi)) {
        if (sensitiveKey.test(match[1])) return '[redacted]'
    }
    // A Basic credential encodes user:password. Keep phrases like "basic movement".
    return safe(
        raw.replace(/\bBasic\s+([A-Za-z0-9+/]+=*)/gi, (whole, encoded) =>
            Buffer.from(encoded, 'base64').includes(':') ? '[redacted]' : whole,
        ),
    )
}

function sanitize(raw: string, settings: boolean) {
    if (/^\s*[[{]/.test(raw)) {
        try {
            return JSON.stringify(
                JSON.parse(raw, (key, value) => {
                    if (settings ? sensitiveSetting(key) : sensitiveKey.test(key)) return undefined
                    return typeof value === 'string' ? scrubText(value) : value
                }),
            )
        } catch {
            if (settings || /^\s*(?:\{|\[\s*[{"])/.test(raw)) return '[redacted]'
        }
    }
    return settings && sensitiveSetting(raw) ? '[redacted]' : scrubText(raw)
}
const config = limited.transform((raw) => sanitize(raw, true))
const payload = limited.transform((raw) => sanitize(raw, false))

export const logSchema = z.strictObject({
    at: timestamp,
    service: text.regex(/^[a-zA-Z0-9._ -]+$/).refine(noCredentialPrefix),
    level: z.enum(['info', 'warn', 'error']),
    message: text.regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/).refine(noCredentialPrefix),
    details: limited.transform(scrubText).optional(),
    traceId: telemetryId,
    spanId: telemetryId.optional(),
    parentSpanId: telemetryId.optional(),
    playerId: telemetryId.optional(),
    gameId: gameId.refine(noCredentialPrefix).optional(),
    sessionId: telemetryId.optional(),
    statusCode: count.min(100).max(599).optional(),
    durationMs: value.optional(),
    retry: z.boolean().optional(),
    timeout: z.boolean().optional(),
    exception: z
        .strictObject({ type: telemetryId, code: telemetryId.optional(), message: text.transform(scrubText) })
        .optional(),
}) satisfies z.ZodType<LogEntry>

const serverSchema = z.strictObject({
    id,
    gameId: gameId,
    region: text,
    status: z.enum(['healthy', 'degraded', 'offline']),
    uptimeSeconds: count,
    players: count,
    matches: count,
    sessions: count,
    cpu: pct.optional(),
    memory: pct.optional(),
    networkMbps: value.optional(),
    fps: value.optional(),
    tickRate: value.optional(),
    pingMs: value.optional(),
    lossPct: pct.optional(),
    disconnects: count.optional(),
}) satisfies z.ZodType<Server>
const sampleSchema = z.strictObject({
    at: timestamp,
    players: count,
    matches: count,
    requestsPerSec: value,
    latencyMs: value,
    errorPct: pct,
    dbMs: value,
}) satisfies z.ZodType<Sample>
const playerSchema = z.strictObject({
    id,
    name: text,
    email: z.email().optional(),
    registeredAt: timestamp,
    lastActive: timestamp,
    plan: text,
    subscription: text,
    balance: z.int(),
    consumed: count.optional(),
    transactionCount: count.optional(),
    matchCount: count.optional(),
    friendCount: count.optional(),
    transactions: z
        .array(z.strictObject({ at: timestamp, amount: z.int(), description: text.transform(safe) }))
        .max(5000),
    friends: z.array(id).max(10000),
    matches: z
        .array(z.strictObject({ gameId: gameId, at: timestamp, result: text, minutes: value.nullable() }))
        .max(5000),
}) satisfies z.ZodType<Omit<Player, 'revision' | 'restrictions' | 'status' | 'suspendedUntil'>>
const versionHistory = z.array(z.strictObject({ version: text, at: timestamp })).max(1000)
const gameSchema = z.strictObject({
    id: gameId,
    name: text,
    creatorId: id.optional(),
    createdAt: timestamp.optional(),
    status: z.enum(['published', 'draft', 'unpublished', 'removed']),
    deployments: versionHistory,
    versions: versionHistory.optional(),
    plays: count.optional(),
    avgMinutes: value.optional(),
}) satisfies z.ZodType<Omit<Game, 'revision'>>
const reportSchema = z.strictObject({
    id,
    at: timestamp,
    targetType: z.enum(['game', 'player']),
    targetId: gameId,
    reason: text.transform(safe),
    evidence: limited.transform(safe),
}) satisfies z.ZodType<Omit<Report, 'status'>>
const change = z.strictObject({
    kind: z.enum(['asset', 'component']),
    action: z.enum(['created', 'modified', 'removed']),
    id: z
        .string()
        .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/)
        .refine(noCredential),
})
const operation = z
    .strictObject({
        id: diagnosticId.optional(),
        dependsOn: z.array(diagnosticId).max(999).optional(),
        changes: z.array(change).max(512).optional(),
        service: z.enum(['Forma', 'Kern', 'Studio']),
        name: text.transform(scrubText),
        model: text.transform(scrubText).optional(),
        config: config.optional(),
        startMs: value,
        durationMs: value,
        status: outcome,
        input: payload,
        output: payload,
        retry: z.boolean(),
        error: z
            .strictObject({
                category: z.enum(['validation', 'timeout', 'provider', 'internal', 'other']),
                code: diagnosticId,
            })
            .optional(),
        fallback: z.strictObject({ strategy: diagnosticId, reason: diagnosticId }).optional(),
        inputTokens: count,
        outputTokens: count,
        cachedTokens: count,
        reasoningTokens: count,
        costUsd: value,
    })
    .refine((op) => op.cachedTokens <= op.inputTokens && op.reasoningTokens <= op.outputTokens)
function validDependencies(operations: z.infer<typeof operation>[]) {
    const byId = new Map<string, string[]>()
    for (const { id, dependsOn = [] } of operations) {
        if (new Set(dependsOn).size !== dependsOn.length) return false
        if (!id) continue
        if (byId.has(id)) return false
        byId.set(id, dependsOn)
    }
    // Producers can report concurrent operations in any order.
    const visiting = new Set<string>()
    const complete = new Set<string>()
    function visit(id: string): boolean {
        if (complete.has(id)) return true
        const parents = byId.get(id)
        if (!parents || visiting.has(id)) return false
        visiting.add(id)
        if (!parents.every(visit)) return false
        visiting.delete(id)
        complete.add(id)
        return true
    }
    return operations.every((op) => !op.dependsOn || op.dependsOn.every(visit))
}

export const generationSchema = z
    .strictObject({
        requestTraceId: diagnosticId.optional(),
        traceId: telemetryId,
        sessionId: telemetryId,
        gameId: gameId.refine(noCredentialPrefix),
        playerId: telemetryId,
        at: timestamp,
        request: z.strictObject({ kind: z.enum(['studio', 'forma']), imageCount: count.optional() }).optional(),
        prompt: payload.optional(),
        response: payload.optional(),
        model: text.transform(scrubText),
        config,
        release: text.transform((raw) => (noCredential(raw) ? scrubText(raw) : '[redacted]')).optional(),
        version: text.transform(scrubText).optional(),
        durationMs: value,
        status: outcome,
        charged: value,
        operations: z.array(operation).max(1000).refine(validDependencies, 'Invalid operation IDs or dependencies'),
    })
    .refine((run) => run.status === 'success' || run.version === undefined) satisfies z.ZodType<Generation>

// Only the console assigns revisions and sanctions. Producers cannot write audit events or grant roles.
export const batchSchema = z
    .strictObject({
        deployments: z
            .array(z.strictObject({ gameId, version: text, at: timestamp }))
            .max(500)
            .optional(),
        games: z.array(gameSchema).max(500).optional(),
        players: z.array(playerSchema).max(500).optional(),
        reports: z.array(reportSchema).max(500).optional(),
        servers: z.array(serverSchema).max(1000).optional(),
        frames: z
            .array(z.strictObject({ serverId: telemetryId, fps: value.max(1000), at: timestamp }))
            .max(1000)
            .optional(),
        api: sampleSchema.omit({ players: true, matches: true }).optional(),
        history: z.array(sampleSchema).max(1000).optional(),
        logs: z.array(logSchema).max(1000).optional(),
        generations: z.array(generationSchema).max(500).optional(),
    })
    .refine((batch) => Object.values(batch).some((events) => events && (!Array.isArray(events) || events.length > 0)))
export type TelemetryBatch = z.infer<typeof batchSchema>
