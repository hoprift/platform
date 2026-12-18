import type { GameId } from './hoprift.ts'
export const gameOrigins: Record<GameId, string> = {
    apex: 'https://racing.ahsmus.com',
    riptide: 'https://shooter.ahsmus.com',
}
export const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hoprift.account')
export class UnauthorizedError extends Error {}
async function send<T>(path: string, method = 'GET', data?: unknown, token?: string): Promise<T> {
    const response = await fetch(path, {
        method,
        cache: 'no-store',
        headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: JSON.stringify(data),
    })
    if (!response.ok) {
        if (path === '/api/party') {
            if (response.status === 404) throw Error('This party has expired or ended.')
            if (response.status === 403) throw Error('You cannot do that in this party.')
            if (response.status === 409) throw Error('Party full, already joined or already invited.')
            if (response.status === 429) throw Error('Wait a moment before sending another message.')
        }
        if (response.status === 401) throw new UnauthorizedError('Check your email and password or sign in again.')
        if (response.status === 429) throw Error('Too many attempts. Try again in a minute.')
        if (response.status === 409) throw Error('This entry already exists.')
        if (response.status === 404 && path === '/api/friends') throw Error('Check the friend code and try again.')
        if (response.status === 404) throw Error('This service is currently unavailable.')
        if (response.status >= 500) throw Error('Unable to reach the server.')
        throw Error('Check your details and try again.')
    }
    if (!response.headers.get('content-type')?.includes('json'))
        throw Error('This service is currently unavailable.')
    return response.json()
}
export const auth = <T,>(path: string, data?: unknown) => send<T>('/api/auth/' + path, data ? 'POST' : 'GET', data)
// The API checks the backing login on every request. Keep the five-minute
// token in this document only, and invalidate it when accounts change.
let credentials: Promise<{token:string}> | undefined
let renewAt = 0
export function forgetToken() { credentials = undefined }
channel?.addEventListener('message',forgetToken)
export async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    if (!credentials || Date.now() >= renewAt) {
        renewAt = Date.now() + 180000
        credentials = auth<{ token:string }>('token')
    }
    const request = credentials
    try {
        const {token} = await request
        return await send<T>(path, method, data, token)
    } catch (error) {
        if (credentials === request) forgetToken()
        throw error
    }
}
