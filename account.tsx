import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import { hopriftGame, type GameId } from './hoprift.ts'
import { PlayerPage, type Profile } from './profile.tsx'
import { PlayerTag, accountValues } from './player-tag.tsx'
import { PlayerAvatar } from './player-avatar.tsx'
import './account.css'
import './pricing.tsx'
import { Rankings } from './rankings.tsx'

const play = new URLSearchParams(location.search).get('play')
const target = play === 'apex' || play === 'riptide' ? play : null
const gameOrigins: Record<GameId, string> = {
    apex: 'https://racing.ahsmus.com',
    riptide: 'https://shooter.ahsmus.com',
}
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('hoprift.account')
async function send<T>(path: string, method = 'GET', data?: unknown, token?: string): Promise<T> {
    const response = await fetch(path, {
        method,
        cache: 'no-store',
        headers: {
            ...(token ? { Authorization: 'Bearer ' + token } : {}),
            ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: JSON.stringify(data),
    })
    if (!response.ok) {
        if (response.status === 401) throw Error('Check your email and password or sign in again.')
        if (response.status === 429) throw Error('Too many attempts. Try again in a minute.')
        if (response.status === 409) throw Error('This entry already exists.')
        if (response.status === 404 && path === '/api/friends') throw Error('Check the friend code and try again.')
        if (response.status === 404) throw Error('This service is currently unavailable.')
        if (response.status >= 500) throw Error('Unable to reach the server.')
        throw Error('Check your details and try again.')
    }
    if (!response.headers.get('content-type')?.includes('json'))
        throw Error('This service is currently unavailable.')
    return response.json()
}
const auth = <T,>(path: string, data?: unknown) => send<T>('/api/auth/' + path, data ? 'POST' : 'GET', data)
async function api<T>(path: string, method = 'GET', data?: unknown): Promise<T> {
    const { token } = await auth<{ token: string }>('token')
    return send<T>(path, method, data, token)
}
function Account() {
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
    // Games run in separate tabs. Refresh the overview on entry and on return.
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
        if (target) {
            const { url, ticket } = await hopriftGame(target, api).launch()
            const origin = new URL(url).origin
            const local = target === 'apex' ? 'http://127.0.0.1:5192' : 'http://127.0.0.1:5193'
            if (origin !== gameOrigins[target] && !(import.meta.env.DEV && origin === local))
                throw Error('Unknown game address.')
            const form = document.createElement('form')
            form.method = 'POST'
            form.action = origin + '/hoprift/start'
            const input = document.createElement('input')
            input.type = 'hidden'
            input.name = 'ticket'
            input.value = ticket
            form.append(input)
            document.body.append(form)
            form.submit()
            return
        }
        await refresh()
        dialog.current?.close()
    }
    useEffect(() => {
        auth<string[]>('providers')
            .then(setProviders)
            .catch(() => {})
        async function restore() {
            try {
                const session = await auth('get-session')
                if (!restoring.current) return
                if (target) {
                    if (session) await enter()
                    else show('Sign in')
                } else if (session) {
                    const profile = await api<Profile>('/api/me')
                    if (restoring.current) setUser(profile)
                }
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
            <dialog
                ref={dialog}
                className="auth"
                aria-label={user ? 'My account' : tab}
                onClose={() => {
                    setVisible(false)
                    dialog.current?.querySelector('form')?.reset()
                    if (target) location.replace('./#games')
                }}
            >
                <div className="account-head">
                    <span className="brand"><svg aria-hidden="true" viewBox="0 0 52 50"><use href="#bunny" /></svg>hoprift</span>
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
                            {target
                                ? 'Sign in to play ' +
                                  (target === 'apex' ? 'Apex Rush' : 'Riptide') +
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
                                            callbackURL: location.href,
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
            {createPortal(<Rankings key={user?.code ?? 'guest'} signedIn={!!user} auth={auth} />, document.getElementById('rankings')!)}
            {['#profile', '#settings', '#friends'].includes(page) && createPortal(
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
createRoot(document.getElementById('account')!).render(<Account />)
