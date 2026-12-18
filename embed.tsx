import { createRoot } from 'react-dom/client'
import { api, gameOrigins, channel } from './client.ts'
import { Social } from './social.tsx'
import type { GameId } from './hoprift.ts'

const root = createRoot(document.getElementById('account')!)
let connected = false
window.addEventListener('message', async event => {
    if (connected || event.source !== parent || parent === window || event.data?.channel !== 'hoprift' || event.data.type !== 'init') return
    const game: GameId = event.data.game
    if (game !== 'apex' && game !== 'riptide') return
    const local = game === 'apex' ? 'http://127.0.0.1:5192' : 'http://127.0.0.1:5193'
    if (event.origin !== gameOrigins[game] && !(import.meta.env.DEV && event.origin === local)) return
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
        root.render(<Social code={code} api={api} origins={gameOrigins} embedded={{game,origin:event.origin}}/>)
    } catch {
        root.render(<a className="social-trigger" href="/" target="_blank" rel="noopener">Sign in</a>)
    }
})
