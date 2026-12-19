import { useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
    Bell,
    Blocks,
    BookOpenText,
    ChevronRight,
    Coins,
    FlaskConical,
    Gamepad2,
    History,
    LayoutDashboard,
    PanelLeft,
    ScrollText,
    Search,
    Server,
    ShieldAlert,
    TriangleAlert,
    Users,
    X,
    type LucideIcon,
} from 'lucide-react'
import type { ModerationRequest, Snapshot } from '../contracts.ts'
import '@fontsource-variable/dm-sans'
import './style.css'
import mark from './mark.svg'
import { Avatar } from './ui.tsx'
import { Overview, Servers } from './monitoring.tsx'
import { Logs, Audit } from './records.tsx'
import { Moderation } from './moderation.tsx'
import { Creation } from './creation.tsx'

const pages = {
    overview: ['Overview', LayoutDashboard],
    games: ['Games', Gamepad2],
    servers: ['Servers', Server],
    logs: ['Logs', ScrollText],
    players: ['Players', Users],
    reports: ['Reports', ShieldAlert],
    tokens: ['Token usage', Coins],
    history: ['Creation history', History],
    traces: ['Execution traces', Blocks],
    audit: ['Audit log', BookOpenText],
} satisfies Record<string, [string, LucideIcon]>
type Page = keyof typeof pages

const groups: [string, Page[]][] = [
    ['Platform', ['overview', 'games', 'servers', 'logs']],
    ['Community', ['players', 'reports']],
    ['Creation', ['tokens', 'history', 'traces']],
    ['Security', ['audit']],
]

function visiblePages(data: Snapshot) {
    return data.role === 'viewer' ? groups.slice(0, 1) : groups
}

function SearchDialog({ data, close }: { data: Snapshot; close: () => void }) {
    const [query, setQuery] = useState('')
    const dialog = useRef<HTMLDialogElement>(null)
    useEffect(() => dialog.current?.showModal(), [])
    const results = [
        ...visiblePages(data).flatMap(([group, entries]) =>
            entries.map((page) => ({ label: pages[page][0], id: page, group })),
        ),
        ...data.games.map((g) => ({ label: g.name, id: 'games/' + g.id, group: 'Game' })),
        ...data.players.map((p) => ({ label: p.name, id: 'players/' + p.id, group: 'Player' })),
        ...data.servers.map((s) => ({ label: s.id, id: 'servers/' + s.id, group: 'Server' })),
        ...data.generations.map((g) => ({ label: g.traceId, id: 'traces/' + g.traceId, group: 'Trace' })),
    ].filter((r) => (r.label + ' ' + r.id).toLowerCase().includes(query.trim().toLowerCase()))
    return (
        <dialog ref={dialog} onClose={close} className="search-dialog" aria-label="Search console">
            <form
                className="toolbar"
                onSubmit={(event) => {
                    event.preventDefault()
                    if (results.length) {
                        location.hash = results[0].id
                        close()
                    }
                }}
            >
                <Search size={20} />
                <input
                    type="search"
                    aria-label="Search console"
                    placeholder="Search pages, games, players, servers and traces"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                />
                <button type="button" className="icon-btn" onClick={close} aria-label="Close search">
                    <X />
                </button>
            </form>
            <div className="search-results">
                {results.map((r) => (
                    <a key={r.id} href={'#' + r.id} onClick={close}>
                        {r.label}
                        <span>{r.group}</span>
                    </a>
                ))}
                {!results.length && <p className="empty">No results found.</p>}
            </div>
        </dialog>
    )
}

function Alerts({ data, onSelect }: { data: Snapshot; onSelect: () => void }) {
    const alerts = data.servers.filter((s) => s.status !== 'healthy')
    return (
        <div className="alerts">
            <button popoverTarget="alerts" className="icon-btn" aria-label={'Server alerts (' + alerts.length + ')'}>
                <Bell />
                {alerts.length > 0 && <i />}
            </button>
            <div popover="auto" id="alerts" className="panel">
                <h2 className="padded">Server alerts</h2>
                {alerts.map((s) => (
                    <a
                        key={s.id}
                        href={'#servers/' + s.id}
                        onClick={() => {
                            document.getElementById('alerts')?.hidePopover()
                            onSelect()
                        }}
                    >
                        <TriangleAlert size={18} />
                        <span>
                            {s.id} is {s.status}
                            <small>
                                {s.region} · {s.pingMs} ms ping
                            </small>
                        </span>
                        <ChevronRight size={16} />
                    </a>
                ))}
                {!alerts.length && <p className="empty">All servers are healthy.</p>}
            </div>
        </div>
    )
}

class ConflictError extends Error {}

async function request(action?: ModerationRequest): Promise<Snapshot> {
    const response = await fetch('/api/ops' + (action ? '/actions' : ''), {
        signal: AbortSignal.timeout(10000),
        cache: 'no-store',
        ...(action && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(action),
        }),
    })
    if (!response.ok) {
        const problem = await response.json().catch(() => null)
        const message = problem?.error || 'The Ops API returned ' + response.status
        if (response.status === 409) throw new ConflictError(message)
        throw Error(message)
    }
    return response.json()
}

function useSnapshot() {
    const [data, setData] = useState<Snapshot>()
    const [error, setError] = useState('')
    const pending = useRef<Promise<Snapshot> | null>(null)
    const refresh = useCallback(async (action?: ModerationRequest): Promise<void> => {
        // A slow poll must never overwrite a later moderation result.
        if (pending.current && !action) return
        const ticket = request(action)
        pending.current = ticket
        try {
            const next = await ticket
            if (pending.current === ticket) {
                setData(next)
                setError('')
            }
        } catch (reason) {
            if (action) {
                if (reason instanceof ConflictError && pending.current === ticket) {
                    // Fetch the decision that superseded this one. Never retry the write.
                    pending.current = null
                    await refresh()
                }
                if (reason instanceof DOMException || reason instanceof TypeError)
                    throw Error('Could not confirm the action. Check the audit log before trying again.')
                throw reason
            }
            if (pending.current === ticket) setError('Connection lost. Retrying every 5 seconds.')
        } finally {
            if (pending.current === ticket) pending.current = null
        }
    }, [])
    useEffect(() => {
        refresh()
        const timer = setInterval(refresh, 5000)
        return () => clearInterval(timer)
    }, [refresh])
    return { data, error, refresh }
}

function App() {
    const { data, error, refresh } = useSnapshot()
    const [route, setRoute] = useState(location.hash)
    const [serverSelection, setServerSelection] = useState(0)
    const [search, setSearch] = useState(false)
    const [toggle, setToggle] = useState(false)
    useEffect(() => {
        function navigate() {
            setRoute(location.hash)
            setToggle(false)
            setSearch(false)
            window.scrollTo(0, 0)
        }
        function shortcut(e: KeyboardEvent) {
            if (e.key === 'Escape') setToggle(false)
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault()
                setSearch(true)
            }
        }
        window.addEventListener('hashchange', navigate)
        window.addEventListener('keydown', shortcut)
        return () => {
            window.removeEventListener('hashchange', navigate)
            window.removeEventListener('keydown', shortcut)
        }
    }, [])
    if (!data)
        return (
            <p className="empty" role="status">
                {error || 'Connecting to Hoprift Ops…'}
            </p>
        )

    const [path, query] = route.slice(1).split('?')
    const [slug, id] = path.split('/')
    const params = new URLSearchParams(query)
    const sections = visiblePages(data)
    const page = sections.flatMap(([, items]) => items).find((key) => key === slug) ?? 'overview'
    const title = pages[page][0]
    const openReports = data.reports.filter((r) => r.status === 'open').length
    return (
        <div className={'shell' + (toggle ? ' toggled' : '')}>
            <button className="scrim" aria-label="Close navigation" onClick={() => setToggle(false)} />
            <aside>
                <a className="brand" href="#overview">
                    <img width="33" height="33" src={mark} alt="" />
                    Hoprift <span>Ops</span>
                </a>
                <nav aria-label="Console">
                    {sections.map(([group, entries]) => (
                        <section key={group}>
                            <h2>{group}</h2>
                            {entries.map((key) => {
                                const [label, Icon] = pages[key]
                                return (
                                    <a
                                        key={key}
                                        href={'#' + key}
                                        aria-current={page === key ? 'page' : undefined}
                                        onClick={() => {
                                            if (matchMedia('(max-width: 900px)').matches) setToggle(false)
                                        }}
                                    >
                                        <Icon />
                                        {label}
                                        {key === 'reports' && openReports > 0 && <span>{openReports}</span>}
                                    </a>
                                )
                            })}
                        </section>
                    ))}
                </nav>
                <div className="identity">
                    <Avatar name={data.actor} />
                    <div>
                        {data.actor}
                        <small>{data.role}</small>
                    </div>
                </div>
            </aside>
            <div className="workspace">
                <header className="topbar">
                    <button className="icon-btn" onClick={() => setToggle(!toggle)} aria-label="Toggle navigation">
                        <PanelLeft />
                    </button>
                    <a className="mobile-brand" href="#overview">
                        <img src={mark} width="26" alt="" />
                        Hoprift Ops
                    </a>
                    <div className="crumb">
                        Operations <ChevronRight size={15} />
                        <strong>{title}</strong>
                    </div>
                    <button className="quick-search" aria-label="Open search" onClick={() => setSearch(true)}>
                        <Search size={17} />
                        <span>Search…</span>
                        <kbd>⌘ K</kbd>
                    </button>
                    <span className={'environment ' + data.environment}>
                        <FlaskConical size={15} />
                        {data.environment === 'mock' ? 'Mock data' : data.environment}
                    </span>
                    <Alerts data={data} onSelect={() => setServerSelection((n) => n + 1)} />
                </header>
                <main key={JSON.stringify([route, data.actor, data.role, data.environment])}>
                    {error && (
                        <div role="alert" className="error">
                            {error}
                        </div>
                    )}
                    {page !== 'overview' && <h1>{title}</h1>}
                    {page === 'overview' && <Overview data={data} refresh={refresh} live={!error} />}
                    {/* Selecting the same alert again does not fire hashchange. */}
                    {page === 'servers' && <Servers key={serverSelection} data={data} id={id} live={!error} />}
                    {page === 'logs' && <Logs data={data} id={id} live={!error} />}
                    {page === 'audit' && <Audit data={data} />}
                    {(page === 'players' || page === 'games' || page === 'reports') && (
                        <Moderation
                            page={page}
                            id={id}
                            publishedOnly={page === 'games' && params.get('status') === 'published'}
                            data={data}
                            submit={refresh}
                        />
                    )}
                    {(page === 'tokens' || page === 'history' || page === 'traces') && (
                        <Creation page={page} id={id} data={data} hours={Number(params.get('hours'))} />
                    )}
                </main>
            </div>
            {search && <SearchDialog data={data} close={() => setSearch(false)} />}
        </div>
    )
}

createRoot(document.getElementById('root')!).render(<App />)
