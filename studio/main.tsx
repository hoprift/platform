import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { profile, readProjects, type Profile, type GameConfig, type Project } from './model'
import './style.css'
import { Cover } from './Cover'
import { Editor } from './Editor'
import { Game } from './Game'

const home = import.meta.env.BASE_URL === '/studio/' && import.meta.env.DEV
    ? 'http://127.0.0.1:5189/' : '/'
const starters:GameConfig[] = [
    {title:'Sunset Sprint',theme:'Sunset',mode:'dodge',difficulty:'Normal'},
    {title:'Ocean Treasure',theme:'Ocean',mode:'collect',difficulty:'Easy'},
    {title:'Forest Frenzy',theme:'Forest',mode:'dodge',difficulty:'Hard'},
]
type View = {page:'library'} | {page:'edit', project?:Project} | {page:'play', id:string}
const library = {page:'library'} as const
const number = new Intl.NumberFormat('en-US')

function Studio({user}:{user:Profile}) {
    const key = 'hoprift.studio.v1.' + user.code
    const [projects,setProjects] = useState<Project[] | null>(() => {
        try { return readProjects(key) } catch { return null }
    })
    const [error,setError] = useState('')
    const [view,setView] = useState<View>(library)
    const [query,setQuery] = useState('')
    useEffect(() => {
        function sync(event:StorageEvent) {
            if (event.key && event.key !== key) return
            try { setProjects(readProjects(key)) } catch { setProjects(null) }
            setView(library)
        }
        window.addEventListener('storage',sync)
        return () => window.removeEventListener('storage',sync)
    },[key])
    useEffect(() => { window.scrollTo(0,0) },[view])
    if (!projects) return <p role="alert">Couldn’t read your local games. Check browser storage and reload.</p>
    function persist(next:Project[]) {
        try {
            localStorage.setItem(key,JSON.stringify(next))
            setProjects(next)
            setError('')
            return true
        } catch {
            setError('Changes could not be saved. Check your browser storage and try again.')
            return false
        }
    }
    function save(config:GameConfig, previous?:Project) {
        const project = {...config, id:previous?.id ?? crypto.randomUUID(),updated:Date.now(),
            runs:previous?.runs ?? 0,best:previous?.best ?? 0}
        if (persist([project,...projects!.filter(p => p.id !== project.id)])) {
            setQuery('')
            setView({page:'play',id:project.id})
        }
    }
    const current = view.page === 'play' && projects.find(p => p.id === view.id)
    const runs = projects.reduce((sum,p) => sum+p.runs,0)
    const visible = projects.filter(p => p.title.toLowerCase().includes(query.trim().toLowerCase()))
    return <>
        {error && <p role="alert">{error}</p>}
        {view.page === 'edit' ? <Editor initial={view.project} onCancel={() => setView(library)}
            onSave={config => save(config,view.project)} /> : current ?
            <section className="preview">
                <button className="back" onClick={() => setView(library)}>← My games</button>
                <div className="row"><h1>{current.title}</h1>
                    <button className="action" onClick={() => setView({page:'edit',project:current})}>Edit game</button>
                </div>
                <p>{current.theme} · {current.difficulty} · Best score {current.best}</p>
                <Game game={current}
                    onStart={() => persist(projects.map(p => p.id === current.id ? {...p,runs:p.runs+1} : p))}
                    onFinish={score => persist(projects.map(p => p.id === current.id ? {...p,best:Math.max(p.best,score)} : p))}/>
            </section> :
            <section className="library">
                <div className="row">
                    <h1>My games</h1>
                    <button className="action primary" onClick={() => setView({page:'edit'})}>＋ New game</button>
                </div>
                <p className="note">Games and playtests are saved in this browser only.</p>
                <div className="metrics">
                    <div><i className="coin" aria-hidden="true">T</i><div>Tokens<strong>{number.format(user.credits)}</strong></div></div>
                    <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 19v-5m7 5V5m7 14V9"/></svg></i>
                        <div>Usage<strong>{number.format(runs)} <small>{runs === 1 ? "playtest" : "playtests"}</small></strong></div></div>
                    <div><i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m3 6 5 5 4-7 4 7 5-5-2 12H5z"/></svg></i>
                        <div>Plan<strong>{user.plan}</strong></div><a href={home+'#pricing'}>View plans ↗</a></div>
                </div>
                <div className="row">
                    <h2>{projects.length ? 'Projects ('+projects.length+')' : 'Start with a template'}</h2>
                    {!!projects.length && <input type="search" placeholder="Search games" aria-label="Search games" value={query} onChange={e => setQuery(e.target.value)}/>}
                </div>
                {!projects.length && <p className="note">Choose a game to create your own playable copy. Playtesting is free.</p>}
                <div className="cards">
                    {!projects.length ? starters.map(s => <button key={s.theme} className="tile" onClick={() => save(s)}>
                        <div className="art"><Cover {...s}/></div>
                        <div className="details"><h3>{s.title} <span>＋</span></h3><span>{s.mode} · {s.difficulty}</span></div>
                    </button>) : visible.map(p => <article className="tile" key={p.id}>
                        <button className="open" onClick={() => setView({page:'play',id:p.id})}>
                            <div className="art"><Cover {...p}/></div>
                            <div className="details"><h3>{p.title}</h3><span>{p.mode} · {p.runs} {p.runs === 1 ? "playtest" : "playtests"}</span></div>
                        </button>
                        <div className="tools">
                            <button onClick={() => setView({page:'play',id:p.id})}>▶ Play</button>
                            <button onClick={() => setView({page:'edit',project:p})}>Edit</button>
                            <button onClick={() => save({...p,title:p.title.slice(0,41)+' (copy)'})}>Duplicate</button>
                            <button onClick={() => {
                                if (confirm('Delete “'+p.title+'” and its playtest history?')) persist(projects.filter(item => item.id !== p.id))
                            }}>Delete</button>
                        </div>
                    </article>)}
                </div>
                {!!projects.length && !visible.length && <p>No matching games. <button className="back" onClick={() => setQuery('')}>Clear search</button></p>}
            </section>}
    </>
}

function App() {
    const [user,setUser] = useState<Profile | null | 'loading' | 'error'>('loading')
    useEffect(() => {
        let request:AbortController
        function refresh() {
            request?.abort()
            request = new AbortController()
            const {signal} = request
            profile(signal).then(value => { if (!signal.aborted) setUser(value) })
                .catch(() => { if (!signal.aborted) setUser('error') })
        }
        refresh()
        const channel = new BroadcastChannel('hoprift.account')
        channel.onmessage = () => { setUser('loading'); refresh() }
        window.addEventListener('focus',refresh)
        return () => { request.abort(); channel.close(); window.removeEventListener('focus',refresh) }
    },[])
    const account = typeof user === 'object' && user
    return <>
        <header><div className="shell">
            <a className="logo" href={home}><svg viewBox="0 0 52 50" aria-hidden="true">
                <path fill="currentColor" d="M10 19C3-1 16-6 21 9l2 7h5l4-10c6-12 17-5 10 13C59 32 49 49 26 49S-7 32 10 19"/>
                <path stroke="var(--yellow)" strokeWidth="4.6" strokeLinecap="round" d="M18 30v5m16-5v5"/>
            </svg>hoprift</a><b>Studio</b>
            <a className="profile" href={home+'#profile'}>{account ? account.name : 'Profile'} ↗</a>
        </div></header>
        <main className="shell">{account ? <Studio key={account.code} user={account}/> :
            user === 'loading' ? <p>Opening Studio…</p> : user === 'error' ?
            <p>Couldn’t load your account. <button className="back" onClick={() => location.reload()}>Retry</button></p> :
            <><h1>Your game studio</h1><p>Sign in to create and play your own games.</p><a className="action primary" href={home+'#profile'}>Sign in on Hoprift ↗</a></>}
        </main>
    </>
}
createRoot(document.getElementById('root')!).render(<App/>)
