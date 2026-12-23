import type { Action, Game, Player, Role } from './contracts.ts'

export const staleTargetMessage = 'This record changed. Review the latest status and select an action again.'

// The API rechecks these rules against the current target on every write.
export function allowedActions(role: Role, target: Player | Game): Action[] {
    if (role !== 'moderator' && role !== 'admin') return []
    const actions: Action[] = []
    if ('restrictions' in target) {
        if (target.status !== 'banned') {
            actions.push('warn')
            if (target.status === 'active') actions.push('suspend')
            if (role === 'admin') actions.push('ban')
        }
        if (target.status !== 'banned' || role === 'admin') {
            for (const capability of ['creation', 'publishing'] as const) {
                if (target.restrictions.includes(capability)) actions.push(`restore-${capability}`)
                else if (target.status !== 'banned') actions.push(`restrict-${capability}`)
            }
            if (target.status !== 'active' && target.restrictions.length) actions.push('restore-account')
            if (target.status !== 'active' || target.restrictions.length) actions.push('restore')
        }
    } else {
        if (!target.creatorId) return []
        if (target.status === 'published') actions.push('disable', 'unpublish')
        if (
            target.restoreStatus &&
            (target.restoreStatus !== 'published' || target.deployments.length > 0) &&
            (target.status === 'disabled' ||
                target.status === 'unpublished' ||
                (target.status === 'removed' && role === 'admin'))
        )
            actions.push('restore')
        if (role === 'admin' && target.status !== 'removed') actions.push('remove')
    }
    return [...actions, 'note']
}
