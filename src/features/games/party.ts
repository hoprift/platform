import { available } from './registry.ts'
import { roomCapacity, type PlayerMode } from '../../../vendor/hoprift-sdk/runtime.js'

// Only these platform runtimes have room adapters. A project preference
// or a link cannot register a runtime.
export function supportsParty(game: unknown) {
    return available(game) && roomCapacity(game) > 0
}

export function fitsRoom(game: unknown, size: number, entry?: Party) {
    return available(game) && Number.isSafeInteger(size) && size > 0 && size <= roomCapacity(game, entry)
}

type Party = {
    id: string
    playerMode?: PlayerMode
    maxPlayers?: number
    game: unknown
    members: {code: string}[]
    launch: string | null
    recent: boolean
    room: string | null
}
type Snapshot = {party: Party | null}
type Request = <T>(path: string, method?: string, data?: unknown) => Promise<T>

export function playingSolo() {
    return !!document.querySelector('.star-dash[data-phase="playing"], .machine[data-phase="waiting"], .machine[data-phase="go"]')
}

export function socialClient(request: Request, solo = () => false): Request {
    return async function social<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
        if (path !== '/api/party') return request(path, method, data)
        if (method === 'GET') {
            const snapshot = await request<Snapshot>(path)
            const p = snapshot.party
            // Preserve the social roster and chat, but never expose an invalid
            // launch to the SDK's navigation, resume or match effects.
            if (p && !fitsRoom(p.game, p.members.length, p)) {
                return {...snapshot, party: {...p, game: available(p.game) && roomCapacity(p.game,p) ? p.game : null,
                    launch: null, recent: false, room: null}} as T
            }
            return snapshot as T
        }
        const {action, party, value} = data as {action:string, party:string, value?:unknown}
        if (solo() && ['join','invite','start','switch','game','create'].includes(action))
            throw Error('Finish your solo game first.')
        if (action === 'game' && !supportsParty(value)) throw Error('Unsupported party game.')
        if (action === 'start' || action === 'switch' || action === 'invite') {
            const {party: current} = await request<Snapshot>(path)
            if (!current || current.id !== party) throw Error('Party changed. Try again.')
            const size = current.members.length
            if (action === 'invite') {
                if (current.game != null && !fitsRoom(current.game, size + 1, current))
                    throw Error('No available seat in this game.')
            } else if (!fitsRoom(value, size, value === current.game ? current : undefined) || (action === 'start' && value !== current.game)) {
                throw Error('Check the selected game and party size.')
            }
        }
        return request(path, method, data)
    }
}
