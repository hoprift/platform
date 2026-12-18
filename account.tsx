import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { launchGame } from './launch.ts'
import { PlayerPage, type Profile } from './profile.tsx'
import { PlayerTag, accountValues } from './player-tag.tsx'
import { PlayerAvatar } from './player-avatar.tsx'
import './style.css'
import './account.css'
import { Rankings } from './rankings.tsx'
import { group, Social } from './social.tsx'

const play = new URLSearchParams(location.search).get('play')
const target = play === 'apex' || play === 'riptide' ? play : null
import { UnauthorizedError, api, auth, channel, gameOrigins, forgetToken } from './client.ts'
function Account({ launchFailed = false }) {
    const dialog = useRef<HTMLDialogElement>(null)
    const restoring = useRef(true)
    const [visible, setVisible] = useState(false)
    const [user, setUser] = useState<Profile | null>(null)
    const [tab, setTab] = useState('Sign in')
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [providers, setProviders] = useState<string[]>([])
    const [page, setPage] = useState(location.hash)
    const [loading, setLoading] = useState(true)
    useEffect(() => {
        const sync = () => setPage(location.hash)
        window.addEventListener('hashchange', sync)
        return () => window.removeEventListener('hashchange', sync)
    }, [])
    const [pending, setPending] = useState<typeof target>(null)
    const [launchError, setLaunchError] = useState('')
    const launching = useRef(false)
    const game = pending ?? target
    async function playGame(id: NonNullable<typeof target>) {
        if (launching.current) return
        launching.current = true
        setLaunchError('')
        try {
            await launchGame(id)
        } catch (error) {
            launching.current = false
            if (error instanceof UnauthorizedError) {
                setUser(null)
                setPending(id)
                show('Sign in')
            } else setLaunchError('Could not launch the game. Please try again.')
        }
    }
    useEffect(() => {
        function click(event: MouseEvent) {
            if (event.defaultPrevented || !(event.target instanceof Element)) return
            const button = event.target.closest<HTMLButtonElement>('button[data-play]')
            if (button) {
                const id = button.dataset.play
                if (id === 'apex' || id === 'riptide') void playGame(id)
                return
            }
            const link = event.target.closest<HTMLAnchorElement>('a[href]')
            if (!link || link.origin !== location.origin || link.pathname !== '/') return
            const id = new URLSearchParams(link.search).get('play')
            if (id !== 'apex' && id !== 'riptide') return
            event.preventDefault()
            void playGame(id)
        }
        const reset = () => { launching.current = false }
        document.addEventListener('click', click)
        for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-play]'))
            button.disabled = false
        window.addEventListener('pageshow', reset)
        return () => {
            document.removeEventListener('click', click)
            window.removeEventListener('pageshow', reset)
        }
    }, [])
    const playerCode = user?.code
    useEffect(() => {
        if (page !== '#profile' || !playerCode) return
        let active = true
        const updateStats = async () => {
            try {
                const next = await api<Profile>('/api/me')
                if (active && next.code === playerCode) {
                    setUser(current => current?.code === playerCode ? next : current)
                }
            } catch { /* Keep the last available stats while offline. */ }
        }
        void updateStats()
        window.addEventListener('focus', updateStats)
        return () => {
            active = false
            window.removeEventListener('focus', updateStats)
        }
    }, [page, playerCode])
    function openProfile() {
        if (!user) return show('Sign in')
        if (location.hash === '#profile') window.dispatchEvent(new Event('open-profile'))
        else location.hash = 'profile'
    }
    function show(next: string) {
        restoring.current = false
        setVisible(false)
        setError('')
        setTab(next)
        if (!dialog.current?.open) dialog.current?.showModal()
    }
    async function run(action: () => Promise<void>) {
        if (busy) return
        setBusy(true)
        setError('')
        try {
            await action()
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Request failed.')

        } finally {
            setBusy(false)
        }
    }
    async function refresh() {
        const profile = await api<Profile>('/api/me')
        setUser(profile)
        return profile
    }
    async function enter() {
        forgetToken()
        if (game) return launchGame(game)
        await refresh()
        dialog.current?.close()
    }
    useEffect(() => {
        auth<string[]>('providers')
            .then(setProviders)
            .catch(() => {})
        async function restore() {
            try {
                if (target && document.getElementById('game-start')) {
                    show('Sign in')
                    if (launchFailed) setError('Could not launch the game. Please try again.')
                    return
                }
                const session = await auth('get-session')
                if (!restoring.current) return
                if (target) {
                    if (session) await enter()
                    else show('Sign in')
                } else if (session) {
                    const profile = await api<Profile>('/api/me')
                    if (restoring.current) setUser(profile)
                } else if (group) show('Sign in')
            } catch {
                // Only an explicit game launch needs a dialog on failure.
                if (target && restoring.current) {
                    show('Sign in')
                    setError('Could not launch the game. Please try again.')
                }
            }
        }
        void restore().finally(() => setLoading(false))
        if (channel) channel.onmessage = async () => {
            restoring.current = false
            try {
                if (await auth('get-session')) await refresh()
                else setUser(null)
            } catch {
                setUser(null)
            }
        }
        return () => {
            restoring.current = false
            if (channel) channel.onmessage = null
        }
    }, [])
    useEffect(() => {
        function openAccount(event: MouseEvent) {
            if (!busy && event.target instanceof Element && event.target.closest('[data-account]'))
                openProfile()
        }
        document.addEventListener('click', openAccount)
        return () => document.removeEventListener('click', openAccount)
    }, [user, busy])
    const signup = tab === 'Sign up'
    async function signIn(data: FormData) {
        const values = accountValues(data)
        await auth(signup ? 'sign-up/email' : 'sign-in/email', values)
        channel?.postMessage('sync')
        await enter()
    }
    const submit = (fn: (values: FormData) => Promise<void>) => (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        run(() => fn(values))
    }
    return (
        <>
            {user && !target && <Social onLaunch={playGame} key={user.code} code={user.code} api={api} origins={gameOrigins} />}
            <button
                className="account-button"
                aria-haspopup={user ? undefined : 'dialog'}
                disabled={busy}
                onClick={() => openProfile()}
            >
                {user ? <PlayerAvatar code={user.code} /> : (
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/></svg>
                )}
                {user?.name ?? 'Sign in'}
            </button>
            {launchError && <button className="launch-error" role="alert" onClick={() => setLaunchError('')}>{launchError} ×</button>}
            <dialog
                ref={dialog}
                className="auth"
                aria-label={user ? 'My account' : tab}
                onClose={() => {
                    setVisible(false)
                    dialog.current?.querySelector('form')?.reset()
                    setPending(null)
                    if (target) location.replace('./#games')
                }}
            >
                <div className="account-head">
                    <span className="brand"><svg aria-hidden="true" viewBox="0 0 52 50">{target ? <image href={new URL('./assets/icon.svg', import.meta.url).href} width="52" height="50" /> : <use href="#bunny" />}</svg>hoprift</span>
                    <button aria-label="Close" onClick={() => dialog.current?.close()}>
                        ×
                    </button>
                </div>
                <>
                        <div className="auth-switch">
                            {['Sign in', 'Sign up'].map((mode) => (
                                <button key={mode} aria-pressed={tab === mode} disabled={busy}
                                    onClick={() => {
                                        if (tab === mode) return
                                        show(mode)
                                        requestAnimationFrame(() => dialog.current?.querySelector('input')?.focus())
                                    }}>
                                    {mode}
                                </button>
                            ))}
                        </div>
                        <h2>{signup ? 'Create account' : 'Welcome back'}</h2>
                        <p>
                            {game
                                ? 'Sign in to play ' +
                                  (game === 'apex' ? 'Apex Rush' : 'Riptide') +
                                  '.'
                                : signup ? 'Save your progress and find friends.' : 'Sign in with your Hoprift account.'}
                        </p>
                        <form onSubmit={submit(signIn)}>
                            {signup && <PlayerTag />}
                            <label>
                                Email
                                <input type="email" name="email" autoComplete="email" placeholder="name@example.com" required />
                            </label>
                            <div>
                                <label htmlFor="account-password">Password</label>
                                <span className="password-field">
                                    <input
                                        id="account-password"
                                        type={visible ? 'text' : 'password'}
                                        autoComplete={signup ? 'new-password' : 'current-password'}
                                        name="password"
                                        minLength={10}
                                        required
                                        placeholder={signup ? 'At least 10 characters' : 'Your password'}
                                    />
                                    <button type="button" aria-label={visible ? 'Hide password' : 'Show password'}
                                        onClick={() => setVisible(!visible)}>
                                        <svg aria-hidden="true" viewBox="0 0 24 24">
                                            <path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>
                                            {visible && <path d="M3 3L21 21"/>}
                                        </svg>
                                    </button>
                                </span>
                            </div>
                            <button className="primary" disabled={busy}>
                                {busy ? 'Please wait…' : signup ? 'Sign up for free' : 'Sign in'}
                                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg>
                            </button>
                        </form>
                        {providers.map((provider) => (
                            <button
                                key={provider}
                                onClick={() =>
                                    run(async () => {
                                        const result = await auth<{ url: string }>('sign-in/social', {
                                            provider,
                                            callbackURL: pending ? location.origin + '/?play=' + pending : location.href,
                                        })
                                        location.assign(result.url)
                                    })
                                }
                            >
                                Continue with {provider}
                            </button>
                        ))}
                </>
                {error && <p role="alert">{error}</p>}
            </dialog>
            {!target && createPortal(<Rankings key={user?.code ?? 'guest'} signedIn={!!user} auth={auth} />, document.getElementById('rankings')!)}
            {!target && ['#profile', '#settings', '#friends'].includes(page) && createPortal(
                user ? (
                    <PlayerPage
                        key={user.code}
                        user={user}
                        page={page}
                        api={api}
                        refresh={async () => {
                            await refresh()
                            channel?.postMessage('sync')
                        }}
                        changePassword={data => auth('change-password', { ...data, revokeOtherSessions: true })}
                        signOut={async () => {
                            await auth('sign-out', {})
                            forgetToken()
                            setUser(null)
                            channel?.postMessage('sync')
                            location.hash = 'start'
                        }}
                    />
                ) : (
                    <section className="wrap guest-player">
                        <h1>{loading ? 'Loading…' : 'Your player profile'}</h1>
                        {!loading && <><p>Sign in to see your stats, friends and settings.</p>
                            <button className="cta" onClick={openProfile}>Sign in</button></>}
                    </section>
                ), document.getElementById('player-page')!
            )}
        </>
    )
}
export function mountAccount(launchFailed = false) {
    createRoot(document.getElementById('account')!).render(<Account launchFailed={launchFailed} />)
}
