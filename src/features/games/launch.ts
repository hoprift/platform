import { hopriftGame, type GameId } from '../../../vendor/hoprift-sdk/hoprift.ts'
import { available, trustedGameOrigin } from './registry.ts'
import { api } from '../../lib/client.ts'

export async function launchGame(target: GameId) {
    if (!available(target)) throw Error('Game unavailable.')
    const { url, ticket } = await hopriftGame(target, api).launch()
    const origin = new URL(url).origin
    if (!trustedGameOrigin(target, origin, location.origin, import.meta.env.DEV))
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
