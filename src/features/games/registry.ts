import type { GameId } from '../../../vendor/hoprift-sdk/hoprift.ts'
import { gameOrigins, localOrigins } from '../../../vendor/hoprift-sdk/hosts.ts'

export const titles: Record<GameId, string> = { apex: 'Apex Rush', riptide: 'Riptide', castaway: 'Castaway', toypanic: 'Toy Panic' }

export function localLobby(origin: string) {
    return origin === 'http://127.0.0.1:5189' || origin === 'http://localhost:5189'
}

export function available(id: unknown, lobby = location.origin): id is GameId {
    if (id === 'toypanic') return localLobby(lobby)
    return id === 'apex' || id === 'riptide' || (id === 'castaway' && (localLobby(lobby) || lobby === 'https://hoprift.com'))
}

export function trustedGameOrigin(id: GameId, origin: string, lobby: string, dev: boolean) {
    if (localLobby(lobby)) return available(id, lobby) && origin === localOrigins[id]
    return available(id, lobby) && (origin === gameOrigins[id] ||
        ((id === 'castaway' ? localLobby(lobby) : dev) && origin === localOrigins[id]))
}
