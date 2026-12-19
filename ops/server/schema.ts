import { z } from 'zod'
import type { Game, Generation, LogEntry, Player, Report, Sample, Server } from '../contracts.ts'

const value = z.number().nonnegative()
const count = value.int()
const pct = value.max(100)
const id = z.string().regex(/^[A-Za-z0-9._~-]{1,160}$/)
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
const sensitiveSetting =
    /(?:password|passwd|pwd|token(?!s\b)|secret|authorization|cookie|credential|signature|(?:api|private|access|signing)[_ -]?key|\bkey\b|\bauth\b|prompt|session|ticket|player)/i
const config = limited.transform((raw) => {
    if (/^\s*[[{]/.test(raw)) {
        try {
            return JSON.stringify(
                JSON.parse(raw, (key, value) => {
                    if (sensitiveSetting.test(key)) return undefined
                    return typeof value === 'string' ? safe(value) : value
                }),
            )
        } catch {
            return '[redacted]'
        }
    }
    return sensitiveSetting.test(raw) ? '[redacted]' : safe(raw)
})

export const logSchema = z.strictObject({
    at: timestamp,
    service: text.regex(/^[a-zA-Z0-9._ -]+$/),
    level: z.enum(['info', 'warn', 'error']),
    message: text.regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/),
    details: limited.transform(safe).optional(),
    traceId: id,
    spanId: id.optional(),
    parentSpanId: id.optional(),
    playerId: id.optional(),
    gameId: gameId.optional(),
    sessionId: id.optional(),
    statusCode: count.min(100).max(599).optional(),
    durationMs: value.optional(),
    retry: z.boolean().optional(),
    timeout: z.boolean().optional(),
    exception: z.strictObject({ type: id, code: id.optional(), message: text.transform(safe) }).optional(),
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
const operation = z
    .strictObject({
        service: z.enum(['Forma', 'Kern', 'Studio']),
        name: text,
        model: text.transform(safe).optional(),
        config: config.optional(),
        startMs: value,
        durationMs: value,
        status: outcome,
        input: limited.transform(safe),
        output: limited.transform(safe),
        retry: z.boolean(),
        inputTokens: count,
        outputTokens: count,
        cachedTokens: count,
        reasoningTokens: count,
        costUsd: value,
    })
    .refine((op) => op.cachedTokens <= op.inputTokens && op.reasoningTokens <= op.outputTokens)
export const generationSchema = z.strictObject({
    traceId: id,
    sessionId: id,
    gameId: gameId,
    playerId: id,
    at: timestamp,
    request: z.strictObject({ kind: z.enum(['studio', 'forma']), imageCount: count.optional() }).optional(),
    prompt: limited.transform(safe).optional(),
    response: limited.transform(safe).optional(),
    model: text.transform(safe),
    config,
    version: text.optional(),
    durationMs: value,
    status: outcome,
    charged: value,
    operations: z.array(operation).max(1000),
}) satisfies z.ZodType<Generation>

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
        api: sampleSchema.omit({ players: true, matches: true }).optional(),
        history: z.array(sampleSchema).max(1000).optional(),
        logs: z.array(logSchema).max(1000).optional(),
        generations: z.array(generationSchema).max(500).optional(),
    })
    .refine((batch) => Object.values(batch).some((events) => events && (!Array.isArray(events) || events.length > 0)))
export type TelemetryBatch = z.infer<typeof batchSchema>
