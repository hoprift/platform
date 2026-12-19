import { profileTabs, showProfile, type ProfileTab } from '../../app/navigation.ts'
import { useEffect, useState, type FormEvent } from 'react'
import { hopriftGame, type GameId, type Progress, type Stats } from '../../../vendor/hoprift-sdk/hoprift.ts'
import { PlayerTag, accountValues } from './player-tag.tsx'
import { PlayerAvatar } from '../../../vendor/hoprift-sdk/player-avatar.tsx'
import './profile.css'
import { studioOrigin } from '../studio/studio-origin.ts'
import { FriendSearch } from '../../../vendor/hoprift-sdk/social.tsx'

type Game = { id: GameId; title: string; stats: Stats }
export type Profile = {
    name: string
    code: string
    avatar: string
    games: Game[]
    credits: number
    plan: string
    moderationWarningAt?: number
}
type Friend = { name: string; code: string; incoming: boolean; accepted: boolean }
type Props = {
    user: Profile
    section: ProfileTab
    api: Parameters<typeof hopriftGame>[1]
    refresh: () => Promise<void>
    changePassword: (data: Record<string, FormDataEntryValue>) => Promise<unknown>
    signOut: () => Promise<void>
}

import { available, titles as games } from '../games/registry.ts'
const count = new Intl.NumberFormat('en-US')

function GameStats({ game, api }: { game: Game; api: Props['api'] }) {
    const [expanded, setExpanded] = useState(false)
    const [failed, setFailed] = useState(false)
    const [progress, setProgress] = useState<Progress>()
    const [leaders, setLeaders] = useState<{ name: string; score: number }[]>()
    const { id, title } = game
    const { played, wins, best } = game.stats
    const rate = played ? Math.round(wins * 100 / played) : 0
    useEffect(() => {
        if (!expanded) return
        let current = true
        const client = hopriftGame(id, api)
        setFailed(false)
        client.load().then(data => { if (current) setProgress(data) })
            .catch(() => { if (current) setFailed(true) })
        client.leaderboard().then(data => { if (current) setLeaders(data) })
            .catch(() => { if (current) setFailed(true) })
        return () => { current = false }
    }, [expanded, api, id])

    return (
        <section className={'scorecard ' + id}>
            <div className="game-art">
                <h3>{title}</h3>
                <a href={'/?play=' + id} aria-label={'Play ' + title}>
                    <svg aria-hidden="true"><use href="#play" /></svg>
                </a>
            </div>
            <div className="numbers">
                <dl>
                    <div><dt>Matches</dt><dd>{count.format(played)}</dd></div>
                    <div><dt>Wins</dt><dd>{count.format(wins)}</dd></div>
                    <div><dt>Best score</dt><dd>{best == null ? '—' : count.format(best)}</dd></div>
                </dl>
                <div className="rate">Win rate <b>{played ? rate + '%' : '—'}</b></div>
                <div className="track"><div style={{ width: rate + '%' }} /></div>
                {!played && <p>Finish your first match to set a record.</p>}
                <button className="expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                    {expanded ? 'Hide details' : 'Details & leaderboard'}<span>{expanded ? '−' : '+'}</span>
                </button>
                {expanded && <div className="breakdown">
                    {failed ? <p role="alert">Some results couldn’t load. Reopen to retry.</p>
                        : (!progress || !leaders) && <p role="status">Loading results…</p>}
                    {progress && <>
                        <h4>Achievements</h4>
                        <p>{progress.achievements.join(', ') || 'No achievements yet.'}</p>
                        <h4>Inventory</h4>
                        <p>{progress.inventory.join(', ') || 'Empty'}</p>
                        <p>{progress.revision ? 'Cloud save · Version ' + progress.revision : 'No cloud save yet'}</p>
                    </>}
                    {leaders && <>
                        <h4>Leaderboard</h4>
                        {leaders.length ? <ol>{leaders.map((entry, rank) =>
                            <li key={rank}>{entry.name} <strong>{count.format(entry.score)}</strong></li>
                        )}</ol> : <p>No verified scores yet.</p>}
                    </>}
                </div>}
            </div>
        </section>
    )
}

function ReflexBest() {
    let best = 0
    try { best = Number(localStorage.getItem('hoprift.blitz.best')) } catch { /* Storage is optional. */ }
    return <div className="reflex-best">
        <svg aria-hidden="true"><use href="#bunny" /></svg>
        <div><h3>Reflex Rush</h3>Best time in this browser</div>
        <strong>{best > 0 ? best + ' ms' : '—'}</strong>
        <a href="/reflex">Play now ↗</a>
    </div>
}

export function PlayerPage({ user, section, api, refresh, changePassword, signOut }: Props) {
    const [friends, setFriends] = useState<Friend[]>()
    const [message, setMessage] = useState('')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    useEffect(() => {
        setMessage('')
        setError('')
        if (section !== 'friends') return
        let active = true
        setFriends(undefined)
        const reload = () => api<Friend[]>('/api/friends').then(list => { if (active) setFriends(list) })
            .catch(() => { if (active) setError('Could not load friends.') })
        void reload()
        window.addEventListener('friends-changed', reload)
        return () => { active = false; window.removeEventListener('friends-changed', reload) }
    }, [section, api])

    async function run(action: () => Promise<void>) {
        if (busy) return
        setBusy(true)
        setMessage('')
        setError('')
        try { await action() }
        catch (e) { setError(e instanceof Error ? e.message : 'Request failed.') }
        finally { setBusy(false) }
    }
    function submit(action: (data: FormData) => Promise<void>) {
        return (event: FormEvent<HTMLFormElement>) => {
            event.preventDefault()
            const form = event.currentTarget
            void run(async () => {
                await action(new FormData(form))
                form.reset()
            })
        }
    }
    async function social(action: string, code: string) {
        await api('/api/friends', 'POST', { action, code })
        setFriends(await api<Friend[]>('/api/friends'))
    }
    return (
        <div className="wrap dashboard">
            <div className={'player-id ' + user.avatar}>
                <PlayerAvatar code={user.code} />
                <div>
                    <div className="eyebrow">Player profile</div>
                    <h1>{user.name}</h1>
                    <p>{user.plan} · {count.format(user.credits ?? 0)} credits</p>
                </div>
                <button disabled={busy} onClick={() => run(signOut)}>Sign out</button>
            </div>
            <div className="player-links">
                {profileTabs.map(({ id, label }) =>
                    <button key={id} type="button" aria-pressed={section === id} onClick={() => showProfile(id)}>
                        {label}
                    </button>
                )}
                <a className="studio-link" href={studioOrigin + '/'}>Go to Studio <span aria-hidden="true">↗</span></a>
            </div>
            {user.moderationWarningAt != null && (
                <p className="feedback" role="alert">
                    <strong>Moderation warning</strong> · {new Date(user.moderationWarningAt).toLocaleDateString()}.
                    Please play fairly and treat other players with respect.
                </p>
            )}
            {error && <p className="feedback" role="alert">{error}</p>}
            {message && <p className="feedback" role="status">{message}</p>}
            {section === 'stats' && <>
                <h2>Game stats</h2>
                <div className="score-grid">
                    {Object.keys(games).filter(id => available(id)).map(id => {
                        const game = user.games.find(item => item.id === id)
                        return <GameStats key={id} api={api} game={game ?? {
                            id, title: games[id], stats: { played: 0, wins: 0, best: null },
                        }} />
                    })}
                </div>
                <ReflexBest />
            </>}
            {section === 'settings' && <>
                <h2>Settings</h2>
                <div className="score-grid">
                    <form className="panel" key={user.name + ':' + user.avatar} onSubmit={submit(async data => {
                        await api('/api/me', 'PUT', accountValues(data))
                        await refresh()
                        setMessage('Profile saved.')
                    })}>
                        <h3>Player details</h3>
                        <PlayerTag initial={user.name} />
                        <label>Profile banner color
                            <select name="avatar" defaultValue={user.avatar}>
                                <option value="violet">Violet</option><option value="lime">Lime</option><option value="mint">Mint</option>
                            </select>
                        </label>
                        <button disabled={busy}>Save profile</button>
                    </form>
                    <form className="panel" onSubmit={submit(async data => {
                        await changePassword(Object.fromEntries(data))
                        setMessage('Password changed.')
                    })}>
                        <h3>Security</h3>
                        <label>Current password<input type="password" name="currentPassword" autoComplete="current-password" required /></label>
                        <label>New password<input type="password" name="newPassword" autoComplete="new-password" minLength={10} required /></label>
                        <button disabled={busy}>Change password</button>
                    </form>
                </div>
            </>}
            {section === 'friends' && <>
                <h2>Friends</h2>
                <div className="score-grid">
                    <div className="panel">
                        <h3>Your friend code</h3>
                        <code>{user.code}</code>
                        <button disabled={busy} onClick={() => run(async () => {
                            await navigator.clipboard.writeText(user.code)
                            setMessage('Code copied.')
                        })}>Copy code</button>
                    </div>
                    <form className="panel" onSubmit={submit(async data => {
                        await social('invite', String(data.get('code')).trim())
                        setMessage('Friend request sent.')
                    })}>
                        <h3>Add a friend</h3>
                        <input name="code" aria-label="Friend code" placeholder="Enter friend code" required />
                        <button disabled={busy}>Send request</button>
                    </form>
                </div>
                <FriendSearch api={api} friends={friends ?? []} invite={code => run(() => social('invite', code))} />
                {!friends && !error && <p>Loading friends…</p>}
                {friends?.length === 0 && <p>Share your code to find your first opponent.</p>}
                {friends?.map(friend => <div className="friend-row" key={friend.code}>
                    <div><PlayerAvatar code={friend.code} /><strong>{friend.name}</strong> · {friend.accepted ? 'Friends' : friend.incoming ? 'New request' : 'Request sent'}</div>
                    {!friend.accepted && friend.incoming && <button disabled={busy} onClick={() => run(() => social('accept', friend.code))}>Accept</button>}
                    <button disabled={busy} onClick={() => run(() => social('remove', friend.code))}>Remove</button>
                </div>)}
            </>}
        </div>
    )
}
