import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { isRoute, navigate, profileTab, profileTabs, subscribeNavigation } from './app/navigation.ts'
import { Companion, Footer, Header, Symbols } from './app/layout.tsx'
import { Hero, Creator, Journey, Worlds, Spotlights, Friends, Challenge } from './pages/home.tsx'
import { Catalog } from './pages/catalog.tsx'
import { IdeaGenerator } from './features/home/idea-generator.tsx'
import { Pricing } from './pages/pricing.tsx'
import { Faq, Guide, Principles, Story, Workshop } from './pages/information.tsx'

const pages = new Map([
    ['/games', { title: 'All games', style: 'browsing' }],
    ['/pricing', { title: 'Pricing', style: 'pricing' }],
    ['/technology', { title: 'Technology', style: 'technology' }],
    ['/about', { title: 'About us', style: 'about' }],
    ['/how-it-works', { title: 'How it works', style: 'explaining' }],
    ['/profile', { title: 'Player profile', style: 'player-view' }],
])

function followLink(event: MouseEvent) {
    if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]')
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin ||
        link.search || link.hash || !isRoute(link.pathname)) return
    event.preventDefault()
    navigate(link.pathname)
}

function positionPage(path: string) {
    if (path === '/create') {
        document.querySelector<HTMLElement>('.idea textarea')?.focus({ preventScroll: true })
        document.querySelector('.creator')?.scrollIntoView()
    } else if (path === '/reflex') {
        const machine = document.querySelector<HTMLElement>('.machine')
        machine?.focus({ preventScroll: true })
        machine?.scrollIntoView({ block: 'center' })
    } else if (path === '/worlds' || path === '/faq') {
        document.querySelector('.' + path.slice(1))?.scrollIntoView()
    } else window.scrollTo(0, 0)
}

function App() {
    const [query, setQuery] = useState('')
    const [category, filter] = useState('all')
    const [route, setRoute] = useState(() => ({ path: location.pathname }))
    const path = query.trim() ? '/games' : route.path
    const active = pages.has(path) ? path : '/'
    const previous = useRef<string>(undefined)
    const [jump, setJump] = useState(false)

    useLayoutEffect(() => subscribeNavigation(() => {
        setQuery('')
        filter('all')
        setRoute({ path: location.pathname })
    }), [])

    useLayoutEffect(() => {
        const page = pages.get(active)
        const title = active === '/profile' ? profileTabs.find(tab => tab.id === profileTab())?.label : page?.title
        document.title = title ? title + ' – Hoprift' : 'Hoprift – Create and play AI games'
        if (page) document.body.classList.add(page.style)
        const from = previous.current
        previous.current = active
        if (from !== '/profile' || active !== '/profile') positionPage(path)
        if (from && from !== active && !query && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setJump(true)
            const timer = window.setTimeout(() => setJump(false), 550)
            return () => {
                clearTimeout(timer)
                if (page) document.body.classList.remove(page.style)
            }
        }
        setJump(false)
        return () => { if (page) document.body.classList.remove(page.style) }
    }, [route, active, path, query])

    return <div onClick={followLink} className="site">
        <Symbols />
        <Header active={active} query={query} search={value => {
            filter('all')
            setQuery(value)
        }} />
        <main>
            <div id="player-page" />
            <Hero />
            <Creator />
            <IdeaGenerator />
            <Journey />
            <Catalog query={query} category={category} filter={filter} />
            <section id="plans" className="wrap" aria-label="Pricing"><Pricing /></section>
            <Worlds />
            <Spotlights />
            <Friends />
            <section id="rankings" className="wrap" aria-label="Game leaderboards" />
            <Challenge />
            <Workshop />
            <Story />
            <Principles />
            <Guide />
            <Faq />
        </main>
        <Footer />
        <Companion />
        {jump && <div className="rift-jump" aria-hidden="true">
            <img src={new URL('./assets/hop.webp', import.meta.url).href} alt="" />
        </div>}
    </div>
}

const root = createRoot(document.getElementById('root')!)
flushSync(() => root.render(<App />))
