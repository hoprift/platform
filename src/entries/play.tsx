import { createRoot } from 'react-dom/client'
import { UnauthorizedError } from '../lib/client.ts'
import { launchGame } from '../features/games/launch.ts'
import icon from '../assets/icon.svg'

const root = createRoot(document.getElementById('root')!)
const spinner = <img id="game-start" src={icon} width={64} height={64} alt="Starting game…" />

async function start() {
    const game = new URLSearchParams(location.search).get('play')
    if (game !== 'apex' && game !== 'riptide') return location.replace('/games')
    document.title = game === 'apex' ? 'Apex Rush' : 'Riptide'
    root.render(spinner)
    try {
        await launchGame(game)
    } catch (error) {
        const { Account } = await import('../features/account/account.tsx')
        root.render(<>{spinner}<div id="account"><Account launchFailed={!(error instanceof UnauthorizedError)} /></div></>)
    }
}
void start()
