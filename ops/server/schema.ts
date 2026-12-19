import { z } from 'zod'
import type { Game, Generation, LogEntry, Player, Report, Sample, Server } from '../contracts.ts'

const value = z.number().nonnegative()
const count = value.int()
const pct = value.max(100)
const id = z.string().regex(/^[A-Za-z0-9._~-]{1,160}$/)
const text = z.string().trim().min(1).max(256)
const limited = z.string().max(8000)
const timestamp = count.max(8_640_000_000_000_000)
const outcome = z.enum(['success', 'cancelled', 'failed'])
const safe = (s: string) =>
    s.replace(
        /\b(?:bearer\s+\S+|[\w-]*(?:password|pwd|token|secret|authorization|cookie|ticket|prompt|player|session|signature|(?:api|private|access)[_-]?key)["']?\s*[:=]\s*[^\n]*|\S+@\S+)/gi,
        '[redacted]',
    )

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
    gameId: id.optional(),
    sessionId: id.optional(),
    statusCode: count.min(100).max(599).optional(),
    durationMs: value.optional(),
    retry: z.boolean().optional(),
    timeout: z.boolean().optional(),
    exception: z.strictObject({ type: id, code: id.optional(), message: text.transform(safe) }).optional(),
}) satisfies z.ZodType<LogEntry>

const serverSchema = z.strictObject({
    id,
    gameId: id,
    region: text,
    status: z.enum(['healthy', 'degraded', 'offline']),
    uptimeSeconds: count,
    players: count,
    matches: count,
    sessions: count,
    cpu: pct,
    memory: pct,
    networkMbps: value,
    fps: value,
    tickRate: value,
    pingMs: value,
    lossPct: pct,
    disconnects: count,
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
    transactions: z
        .array(z.strictObject({ at: timestamp, amount: z.int(), description: text.transform(safe) }))
        .max(5000),
    friends: z.array(id).max(10000),
    matches: z.array(z.strictObject({ gameId: id, at: timestamp, result: text, minutes: value.nullable() })).max(5000),
}) satisfies z.ZodType<Omit<Player, 'revision' | 'restrictions' | 'status' | 'suspendedUntil'>>
const versionHistory = z.array(z.strictObject({ version: text, at: timestamp })).max(1000)
const gameSchema = z.strictObject({
    id,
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
    targetId: id,
    reason: text.transform(safe),
    evidence: limited.transform(safe),
}) satisfies z.ZodType<Omit<Report, 'status'>>
const operation = z
    .strictObject({
        service: z.enum(['Forma', 'Kern', 'Studio']),
        name: text,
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
    gameId: id,
    playerId: id,
    at: timestamp,
    prompt: limited.transform(safe).optional(),
    response: limited.transform(safe).optional(),
    model: text,
    config: limited.transform(safe),
    version: text.optional(),
    durationMs: value,
    status: outcome,
    charged: value,
    operations: z.array(operation).max(1000),
}) satisfies z.ZodType<Generation>

// Only the console assigns revisions and sanctions. Producers cannot write audit events or grant roles.
export const batchSchema = z
    .strictObject({
        games: z.array(gameSchema).max(500).optional(),
        players: z.array(playerSchema).max(500).optional(),
        reports: z.array(reportSchema).max(500).optional(),
        servers: z.array(serverSchema).max(1000).optional(),
        history: z.array(sampleSchema).max(1000).optional(),
        logs: z.array(logSchema).max(1000).optional(),
        generations: z.array(generationSchema).max(500).optional(),
    })
    .refine((batch) => Object.values(batch).some((events) => events.length > 0))
export type TelemetryBatch = z.infer<typeof batchSchema>
