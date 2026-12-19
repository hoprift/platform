export const profileTabs = [
    { id: 'stats', label: 'My stats' },
    { id: 'friends', label: 'Friends' },
    { id: 'settings', label: 'Settings' },
] as const
export type ProfileTab = typeof profileTabs[number]['id']

export function profileTab(): ProfileTab | null {
    if (location.pathname !== '/profile' || location.hash) return null
    return profileTabs.find(tab => tab.id === history.state?.profileTab)?.id ?? 'stats'
}

export const routes = ['/', '/games', '/pricing', '/technology', '/about', '/how-it-works',
    '/profile', '/create', '/reflex', '/worlds', '/faq'] as const
export type Route = typeof routes[number]

export function isRoute(path: string): path is Route {
    return routes.some(route => route === path)
}

const aliases = new Map([
    ['start', '/'], ['ueber-uns', '/about'], ['blitztest', '/reflex'], ['studio', '/technology'],
])

function normalizeLocation() {
    const { hash, pathname, search } = location
    if (!hash) return
    const name = hash.slice(1)
    if (name === 'friends' || name === 'settings' || name === 'profile') {
        const profileTab = name === 'profile' ? 'stats' : name
        history.replaceState({ profileTab }, '', '/profile' + search)
    } else {
        const path = aliases.get(name) ?? '/' + name
        history.replaceState(history.state, '', (isRoute(path) ? path : pathname) + search)
    }
}

export function subscribeNavigation(update: () => void) {
    window.addEventListener('hoprift:navigate', update)
    return () => window.removeEventListener('hoprift:navigate', update)
}

function notify() {
    window.dispatchEvent(new Event('hoprift:navigate'))
}

export function navigate(path: Route, tab: ProfileTab = 'stats') {
    const profile = path === '/profile'
    if (location.pathname !== path || (profile && profileTab() !== tab))
        history.pushState(profile ? { profileTab: tab } : null, '', path)
    notify()
}

export function showProfile(tab: ProfileTab) {
    navigate('/profile', tab)
}

window.addEventListener('popstate', () => {
    normalizeLocation()
    notify()
})
normalizeLocation()
