import type { Server } from './contracts.ts'

export interface AlertRules {
    outage: boolean
    performance: boolean
    abnormalActivity: boolean
    pingMs: number
    disconnects: number
}

export const defaultRules: AlertRules = {
    outage: true,
    performance: true,
    abnormalActivity: true,
    pingMs: 200,
    disconnects: 50,
}

export function validRules(value: unknown): value is AlertRules {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const rules = value as Record<string, unknown>
    const keys = Object.keys(defaultRules)
    return (
        Object.keys(rules).length === keys.length &&
        keys.every((key) => Object.hasOwn(rules, key)) &&
        typeof rules.outage === 'boolean' &&
        typeof rules.performance === 'boolean' &&
        typeof rules.abnormalActivity === 'boolean' &&
        [rules.pingMs, rules.disconnects].every((n) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0)
    )
}

// Group all current conditions for a single instance under one link in the bell.
export function serverAlerts(servers: Server[], rules: AlertRules) {
    return servers.flatMap((server) => {
        const { status, pingMs, disconnects } = server
        // Offline instances may still carry stale gameplay readings.
        const online = status !== 'offline'
        const outage = rules.outage && !online
        const degraded = online && rules.performance && status === 'degraded'
        const highPing = online && rules.performance && pingMs !== undefined && pingMs >= rules.pingMs
        const abnormal =
            online && rules.abnormalActivity && disconnects !== undefined && disconnects >= rules.disconnects
        return outage || degraded || highPing || abnormal ? [{ server, outage, degraded, highPing, abnormal }] : []
    })
}
