import { z } from 'zod'
import type { Authenticate } from './gateway.ts'

const accountId = z.string().regex(/^[A-Za-z0-9._~-]{1,160}$/)
const staffRole = z.enum(['viewer', 'moderator', 'admin'])
const staffList = z.record(accountId, staffRole)
export const staffIdentity = z.object({ actor: accountId, role: staffRole })
const sessionResult = z.object({
    user: z.object({ id: z.string() }),
    session: z.object({ userId: z.string(), expiresAt: z.iso.datetime({ offset: true }) }),
})

export function staffAuth(authOrigin: string, staffJson: string): Authenticate {
    const url = new URL(authOrigin)
    const loopback = ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
    if (
        (url.protocol !== 'https:' && !(loopback && url.protocol === 'http:')) ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
    )
        throw Error('Use an HTTPS or loopback Hoprift auth origin.')
    const staff = new Map(Object.entries(staffList.parse(JSON.parse(staffJson))))
    if (!staff.size) throw Error('Configure OPS_STAFF with Hoprift account IDs and roles.')
    const endpoint = new URL('/api/auth/get-session', url)
    return async (req) => {
        // Kern uses the hoprift cookie prefix, with __Secure- on HTTPS deployments.
        const cookies = (req.headers.cookie ?? '')
            .split(';')
            .map((part) => part.trim())
            .filter((part) => /^(?:__Secure-)?hoprift\.session_token=[^\s,;]+$/.test(part))
        if (cookies.length !== 1) return null
        const response = await fetch(endpoint, {
            headers: { cookie: cookies[0] },
            redirect: 'manual',
            signal: AbortSignal.timeout(3000),
        })
        if (!response.ok) {
            await response.body?.cancel()
            if (response.status === 401 || response.status === 403) return null
            throw Error('Hoprift session service unavailable.')
        }
        const result = sessionResult.safeParse(await response.json())
        if (!result.success) return null
        const { user, session } = result.data
        if (user.id !== session.userId || !(Date.parse(session.expiresAt) > Date.now())) return null
        const role = staff.get(user.id)
        return role ? { actor: user.id, role } : null
    }
}
