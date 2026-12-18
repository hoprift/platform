import { UnauthorizedError } from './client.ts'
import { launchGame } from './launch.ts'

async function start() {
    const game = new URLSearchParams(location.search).get('play')
    if (game !== 'apex' && game !== 'riptide') return location.replace('/#games')
    document.title = game === 'apex' ? 'Apex Rush' : 'Riptide'
    try {
        await launchGame(game)
    } catch (error) {
        const { mountAccount } = await import('./account.tsx')
        mountAccount(!(error instanceof UnauthorizedError))
    }
}
void start()
