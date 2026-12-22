import { available, trustedGameOrigin } from '../features/games/registry.ts'
import { createRoot } from 'react-dom/client'
import { api, socialApi, partyEvents, channel } from '../lib/client.ts'
import { Social } from '../../vendor/hoprift-sdk/social.tsx'
import type { GameId } from '../../vendor/hoprift-sdk/hoprift.ts'

const root = createRoot(document.getElementById('account')!)
let connected = false
window.addEventListener('message', async event => {
    if (connected || event.source !== parent || parent === window || event.data?.channel !== 'hoprift' || event.data.type !== 'init') return
    const game: GameId = event.data.game
    if (!available(game) || !trustedGameOrigin(game, event.origin, location.origin, import.meta.env.DEV)) return
    connected = true
    try {
        const {code,name,avatar} = await api<{code:string;name:string;avatar:string}>('/api/me')
        parent.postMessage({channel:'hoprift',type:'profile',name,avatar},event.origin)
        channel?.addEventListener('message',async()=>{
            try {
                if ((await api<{code:string}>('/api/me')).code === code) return
            } catch { /* The login may have ended in a different tab. */ }
            root.unmount()
            parent.postMessage({channel:'hoprift',type:'lobby'},event.origin)
        })
        root.render(<Social code={code} api={socialApi} events={partyEvents} embedded={{game,origin:event.origin,playerMode:event.data.playerMode,maxPlayers:event.data.maxPlayers}}/>)
    } catch {
        root.render(<a className="social-trigger" href="/" target="_blank" rel="noopener">Sign in</a>)
    }
})
