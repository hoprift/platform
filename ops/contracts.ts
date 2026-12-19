import type { AlertRules } from './alerts.ts'

// Wire format for the local Ops API. All timestamps are Unix milliseconds.
export type Role = 'viewer' | 'moderator' | 'admin'
export type Target = 'player' | 'game'
export const actions = [
    'warn',
    'suspend',
    'ban',
    'restrict-creation',
    'restrict-publishing',
    'restore-creation',
    'restore-publishing',
    'restore-account',
    'note',
    'disable',
    'unpublish',
    'remove',
    'restore',
    'dismiss',
] as const
export type Action = (typeof actions)[number]

export interface ModerationRequest {
    targetType: Target
    targetId: string
    targetRevision: string
    action: Action
    reason: string
    reportId?: string
}

export interface Player {
    id: string
    revision: string
    name: string
    email?: string
    status: 'active' | 'suspended' | 'banned'
    suspendedUntil?: number
    restrictions: string[]
    registeredAt: number
    lastActive: number
    plan: string
    subscription: string
    balance: number
    consumed?: number
    transactionCount?: number
    matchCount?: number
    friendCount?: number
    transactions: { at: number; amount: number; description: string }[]
    friends: string[]
    matches: { gameId: string; at: number; result: string; minutes: number | null }[]
}

export interface Game {
    id: string
    revision: string
    name: string
    creatorId?: string
    createdAt?: number
    status: 'draft' | 'published' | 'unpublished' | 'disabled' | 'removed'
    restoreStatus?: Game['status']
    deployments: { version: string; at: number }[]
    versions?: { version: string; at: number }[]
    plays?: number
    avgMinutes?: number
}

export interface Server {
    id: string
    gameId: string
    region: string
    status: 'healthy' | 'degraded' | 'offline'
    uptimeSeconds: number
    players: number
    matches: number
    sessions: number
    cpu?: number
    memory?: number
    networkMbps?: number
    fps?: number
    tickRate?: number
    pingMs?: number
    lossPct?: number
    disconnects?: number
}

export interface Sample {
    matches: number
    at: number
    players: number
    requestsPerSec: number
    latencyMs: number
    errorPct: number
    dbMs: number
}

export interface LogEntry {
    at: number
    service: string
    level: 'info' | 'warn' | 'error'
    message: string
    gameId?: string
    playerId?: string
    sessionId?: string
    traceId: string
    details?: string
    spanId?: string
    parentSpanId?: string
    durationMs?: number
    statusCode?: number
    retry?: boolean
    timeout?: boolean
    exception?: { type: string; code?: string; message: string }
}

export interface Report {
    id: string
    targetType: Target
    targetId: string
    at: number
    reason: string
    evidence: string
    status: 'open' | 'resolved'
}

export interface AuditEntry {
    at: number
    actor: string
    targetType: Target | 'console'
    targetId: string
    action: string
    reason: string
    before: string
    after: string
    success: boolean
    traceId: string
}

export interface Operation {
    // Read-only tool spans carry timing but no model, token or cost measurements.
    // A parent span can be external and does not imply a sequential dependency.
    source?: 'span'
    parentSpanId?: string
    // IDs are local to a generation. Omitted edges mean dependencies were not recorded.
    id?: string
    dependsOn?: string[]
    // Omitted if the producer cannot report a diff. Never include file contents.
    changes?: { kind: 'asset' | 'component'; action: 'created' | 'modified' | 'removed'; id: string }[]
    service: 'Forma' | 'Kern' | 'Studio'
    name: string
    // Omitted settings inherit the generation defaults independently.
    model?: string
    config?: string
    startMs: number
    durationMs: number
    status: 'success' | 'failed' | 'cancelled'
    input: string
    output: string
    retry: boolean
    // Stable identifiers only. Human-readable diagnostics belong in the restricted output.
    error?: { category: 'validation' | 'timeout' | 'provider' | 'internal' | 'other'; code: string }
    fallback?: { strategy: string; reason: string }
    // Cached and reasoning counts are subsets of input and output respectively.
    inputTokens: number
    outputTokens: number
    cachedTokens: number
    reasoningTokens: number
    costUsd: number
}

export interface Generation {
    requestTraceId?: string
    traceId: string
    sessionId: string
    gameId: string
    playerId: string
    at: number
    request?: { kind: 'studio' | 'forma'; imageCount?: number }
    detailsExpired?: boolean
    prompt?: string
    response?: string
    model: string
    config: string
    // Service release that processed the attempt, independent of the resulting game version.
    release?: string
    version?: string
    durationMs: number
    status: Operation['status']
    charged: number
    operations: Operation[]
}

export interface Snapshot {
    environment: 'mock' | 'staging' | 'production'
    actor: string
    role: Role
    now: number
    alertRules: AlertRules
    games: Game[]
    servers: Server[]
    history: Sample[]
    logCursor?: number
    logs: LogEntry[]
    players: Player[]
    reports: Report[]
    auditCursor?: number
    audit: AuditEntry[]
    generations: Generation[]
}
