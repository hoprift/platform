
import { playingSolo, shownParty, socialClient } from '../features/games/party.ts'
export const socialApi = socialClient(api, playingSolo)
export { gameOrigins } from '../../vendor/hoprift-sdk/hosts.ts'
export const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hoprift.account')
export class UnauthorizedError extends Error {}
function request(path: string, method = 'GET', data?: unknown, token?: string, signal?: AbortSignal) {
    const ids = crypto.getRandomValues(new Uint8Array(24))
    const context = Array.from(ids, byte => byte.toString(16).padStart(2, '0')).join('')
    return fetch(path, {
        signal,
        method,
        cache: 'no-store',
        headers: {
            traceparent: `00-${context.slice(0, 32)}-${context.slice(32)}-01`,
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: JSON.stringify(data),
    })
}
async function send<T>(path: string, method = 'GET', data?: unknown, token?: string): Promise<T> {
    const response = await request(path, method, data, token)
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
type Credential = {token:string, verifiedCode?:string}
let credentials: Promise<Credential> | undefined
let renewAt = 0
export function forgetToken() { credentials = undefined }
channel?.addEventListener('message',forgetToken)
async function authenticated<T>(run: (credential:Credential) => Promise<T>): Promise<T> {
    if (!credentials || Date.now() >= renewAt) {
        renewAt = Date.now() + 180000
        credentials = auth<{ token:string }>('token').then(({token}) => ({token}))
    }
    const request = credentials
    try {
        const credential = await request
        if (!credential.token) throw new UnauthorizedError()
        return await run(credential)
    } catch (error) {
        if (credentials === request) forgetToken()
        throw error
    }
}
export function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    return authenticated(({token}) => send<T>(path, method, data, token))
}

export function accountProfile<T extends {code:string}>() {
    return authenticated(async credential => {
        const profile = await send<T>('/api/me', 'GET', undefined, credential.token)
        credential.verifiedCode = profile.code
        return profile
    })
}

export const partyEvents = {
    open: (signal: AbortSignal) => authenticated(async ({token}) => {
        const response = await request('/api/party/events', 'GET', undefined, token, signal)
        // Forces a new token for the next attempt.
        if (response.status === 401) throw new UnauthorizedError()
        return response
    }),
    shown: shownParty,
}

// Pin each new credential to the profile shown in the embedding Studio.
export function accountResponse(code:string, signal:AbortSignal, path:string, method:string, data?:unknown) {
    return authenticated(async credential => {
        if (!credential.verifiedCode) {
            const profile = await send<{code:string}>('/api/me', 'GET', undefined, credential.token)
            credential.verifiedCode = profile.code
        }
        if (credential.verifiedCode !== code) throw new UnauthorizedError()
        return request(path, method, data, credential.token, signal)
    })
}
