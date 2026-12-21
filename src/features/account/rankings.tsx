import { useEffect, useRef, useState } from 'react'
import { type GameId, hopriftGame } from '../../../vendor/hoprift-sdk/hoprift.ts'
import './rankings.css'

type Entry = { name: string; score: number }
type Board = { rows?: Entry[]; state: 'loading' | 'current' | 'offline' | 'private' }
import { available, titles } from '../games/registry.ts'
const ids = Object.keys(titles).filter(id => available(id))
const format = new Intl.NumberFormat('en-US')

export function Rankings({ signedIn, auth }: {
    signedIn: boolean
    auth: <T>(path: string) => Promise<T>
}) {
    const [boards, setBoards] = useState<Record<GameId, Board>>({
        apex: { state: 'loading' }, riptide: { state: 'loading' }, castaway: { state: 'loading' }, toypanic: { state: 'loading' },
    })
    const [retry, setRetry] = useState(0)
    const [pending, setPending] = useState(false)
    const heading = useRef<HTMLDivElement>(null)
    useEffect(() => {
        let visible = false
        let disposed = false
        let timer: number
        let fetching = false
        const update = async () => {
            window.clearTimeout(timer)
            if (!visible || document.hidden || fetching || disposed) return
            fetching = true
            setPending(true)
            const token = signedIn ? auth<{ token: string }>('token') : null
            await Promise.all(ids.map(async id => {
                let restricted = false
                try {
                    const credentials = await token
                    const client = hopriftGame(id, async path => {
                        const response = await fetch(path, {
                            cache: 'no-store',
                            signal: AbortSignal.timeout(15000),
                            headers: credentials ? { Authorization: 'Bearer ' + credentials.token } : {},
                        })
                        restricted = [401, 403].includes(response.status)
                        if (!response.ok) throw Error()
                        return response.json()
                    })
                    const rows = await client.leaderboard()
                    if (!Array.isArray(rows) || !rows.every(row =>
                        typeof row?.name === 'string' && Number.isFinite(row.score))) throw Error()
                    if (!disposed) setBoards(prev => ({
                        ...prev, [id]: { rows: rows.slice(0, 3), state: 'current' },
                    }))
                } catch {
                    if (!disposed) setBoards(prev => ({
                        ...prev, [id]: restricted ? { state: 'private' } : { ...prev[id], state: 'offline' },
                    }))
                }
            }))
            if (disposed) return
            fetching = false
            setPending(false)
            if (visible && !document.hidden) timer = window.setTimeout(update, 60000)
        }
        const observer = new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting
            void update()
        })
        observer.observe(heading.current!.parentElement!)
        document.addEventListener('visibilitychange', update)
        return () => {
            disposed = true
            window.clearTimeout(timer)
            document.removeEventListener('visibilitychange', update)
            observer.disconnect()
        }
    }, [signedIn, auth, retry])

    const offline = ids.some(id => boards[id].state === 'offline')
    const locked = ids.some(id => boards[id].state === 'private')
    return <>
        <div className="rank-head" ref={heading}>
            <div><div className="eyebrow">Top 3 · Online matches</div><h2>Leaderboards</h2></div>
            {offline ? <button disabled={pending} onClick={() => setRetry(n => n + 1)}>
                {pending ? 'Refreshing…' : 'Retry ↻'}
            </button> : !locked && <span>{pending || !boards.apex.rows ? 'Updating…' : 'Updates every minute'}</span>}
        </div>
        <div className="boards">
            {ids.map(id => {
                const { rows, state } = boards[id]
                return <section className={'board ' + id} key={id}>
                    <h3><svg aria-hidden="true" viewBox="0 0 32 32">
                        <path d="M8 5h16v7a8 8 0 0 1-16 0zM8 8H3q0 8 6 8m15-8h5q0 8-6 8m-7 5v6m-6 0h12"/>
                    </svg>{titles[id]}</h3>
                    {state === 'loading' && <p>Checking scores…</p>}
                    {state === 'private' && <p>{signedIn ? 'Scores are unavailable for this account.' : 'Sign in to see the top players.'}</p>}
                    {state === 'offline' && <p>{rows ? 'Last available results · Update failed' : 'Scores are temporarily unavailable.'}</p>}
                    {rows && (rows.length ? <ol>{rows.map(({name, score}, i) =>
                        <li key={i}><span>{i + 1}</span><b>{name}</b><strong>{format.format(score)}</strong></li>
                    )}</ol> : <p>No verified scores yet.</p>)}
                </section>
            })}
        </div>
        {locked && !signedIn && <button className="cta" data-account>Sign in</button>}
    </>
}
