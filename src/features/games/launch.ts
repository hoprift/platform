import { hopriftGame, type GameId } from '../../../vendor/hoprift-sdk/hoprift.ts'
import { api, gameOrigins } from '../../lib/client.ts'

export async function launchGame(target: GameId) {
    const { url, ticket } = await hopriftGame(target, api).launch()
    const origin = new URL(url).origin
    const local = target === 'apex' ? 'http://127.0.0.1:5192' : 'http://127.0.0.1:5193'
    if (origin !== gameOrigins[target] && !(import.meta.env.DEV && origin === local))
        throw Error('Unknown game address.')
    const form = document.createElement('form')
    form.target = '_self'
    form.method = 'POST'
    form.action = origin + '/hoprift/start'
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = 'ticket'
    input.value = ticket
    form.append(input)
    document.body.append(form)
    form.submit()
}
