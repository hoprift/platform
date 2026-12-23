import type { Game } from '../contracts.ts'

export function deploymentHistory(deployments: Game['deployments']) {
    return deployments.toSorted((a, b) => b.at - a.at)
}
