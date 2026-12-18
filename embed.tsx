import { createRoot } from 'react-dom/client'
import { api, gameOrigins } from './client.ts'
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
        const {code} = await api<{code:string}>('/api/me')
        root.render(<Social code={code} api={api} origins={gameOrigins} embedded={{game,origin:event.origin}}/>)
    } catch {
        root.render(<a className="social-trigger" href="/" target="_blank" rel="noopener">Sign in</a>)
    }
})
