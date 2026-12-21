import { available } from '../features/games/registry.ts'
import { soundEnabled, toggleSound } from '../lib/sound.ts'
import { useLayoutEffect, useState } from 'react'
import { Account } from '../features/account/account.tsx'

export function Symbols() {
    return (
      <svg className="symbols" aria-hidden="true">
        <symbol id="play" viewBox="0 0 24 24"><path d="M6 4Q6 2 8 3L21 11Q23 12 21 13L8 21Q6 22 6 20Z" fill="currentColor" stroke="none"/></symbol>
        <symbol id="heart" viewBox="0 0 24 24"><path d="M12 21 3.5 12C-2 5 7 0 12 6C17 0 26 5 20.5 12Z"/></symbol>
        <symbol id="arrow" viewBox="0 0 24 24"><path d="m9 5 7 7-7 7"/></symbol>
        <symbol id="bunny" viewBox="0 0 52 50">
          <path fill="currentColor" stroke="none" d="M10 19C3-1 16-6 21 9l2 7h5l4-10c6-12 17-5 10 13C59 32 49 49 26 49S-7 32 10 19"/>
          <path stroke="var(--yellow)" strokeWidth="4.6" d="M18 30v5m16-5v5"/>
        </symbol>
        <symbol id="spark" viewBox="0 0 64 64"><path d="M32 2Q35 28 62 32Q35 35 32 62Q29 36 2 32Q29 28 32 2Z" fill="currentColor" stroke="currentColor"/></symbol>
        <symbol id="pad" viewBox="0 0 108 80">
          <path d="M35 10Q15 6 9 32L4 57C0 79 21 80 34 61H74C87 80 108 79 104 57L99 32Q93 6 73 10Q54 14 35 10Z" fill="var(--purple)" strokeWidth="5"/>
          <path d="M22 36h18m-9-9v18" strokeWidth="7"/>
          <path d="M72 40h.1M84 31h.1" strokeWidth="10"/>
        </symbol>
      </svg>
    )
}

export function Header({ active, query, search }: { active: string; query: string; search: (value: string) => void }) {
    // Profile and ranking portals need their targets in the mounted main element.
    const [audio, setAudio] = useState(soundEnabled)
    const [mounted, setMounted] = useState(false)
    useLayoutEffect(() => setMounted(true), [])
    return (
      <header>
        <div className="wrap bar">
          <a href="/" aria-label="Hoprift home"><span className="brand"><svg aria-hidden="true" viewBox="0 0 52 50"><use href="#bunny"/></svg>hoprift</span></a>
          <nav aria-label="Main navigation">
            <a href="/" aria-current={active === "/" ? "page" : undefined}>Home</a>
            <a href="/games" aria-current={active === "/games" ? "page" : undefined}>All games</a>
            <a href="/how-it-works" aria-current={active === "/how-it-works" ? "page" : undefined}>How it works</a>
            <a href="/pricing" aria-current={active === "/pricing" ? "page" : undefined}>Pricing</a>
            <a href="/about" aria-current={active === "/about" ? "page" : undefined}>About us</a>
          </nav>
          <label className="search">
            <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
            <input value={query} onChange={event => search(event.target.value)} onKeyDown={event => {
              if (event.key === "Escape" && !query) event.currentTarget.blur()
            }} type="search" aria-label="Search games" placeholder="Search games" autoComplete="off" />
            <kbd>/</kbd>
          </label>
          <button className="audio-toggle" aria-label="Sound effects" title={audio ? 'Mute sound effects' : 'Enable sound effects'}
              aria-pressed={audio} onClick={() => { toggleSound(); setAudio(soundEnabled()) }}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 9h4l5-5v16l-5-5H3z" fill="currentColor"/>
              <path className="off" d="m16 10 5 5m0-5-5 5"/>
              <path className="on" d="M16 8q4 4 0 8m3-11q7 7 0 14"/>
            </svg>
          </button>
          <div id="account">{mounted && <Account />}</div>
        </div>
      </header>
    )
}

export function Footer() {
    return (
      <footer>
        <img className="footer-art" loading="lazy" src={new URL('../assets/stories/footer.webp', import.meta.url).href} alt="Hop waving between a seaside racetrack and a Japanese arena" />
        <div className="wrap">
          <div className="footer-top">
            <div><h2>One more<br />round?</h2><a className="cta" href="/games"><svg aria-hidden="true"><use href="#play"/></svg>Let’s play</a></div>
            <div className="links"><b>Play</b><a href="/games">All games</a><button type="button" data-play="apex" disabled>Apex Rush</button><button type="button" data-play="riptide" disabled>Riptide</button>{available('castaway') && <button type="button" data-play="castaway" disabled>Castaway</button>}{available('toypanic') && <button type="button" data-play="toypanic" disabled>Toy Panic</button>}<a href="/reflex">Reflex Rush</a></div>
            <div className="links"><b>Hoprift</b><a href="/pricing">Pricing</a><a href="/worlds">Explore the worlds</a><a href="/technology">Technology</a><a href="/how-it-works">How it works</a><a href="/about">About us</a><button data-account>My account</button><a href="/faq">FAQ</a></div>
            <button className="top" aria-label="Back to top">↑</button>
          </div>
          <a className="wordmark" href="/" aria-label="Hoprift home"><svg aria-hidden="true"><use href="#bunny"/></svg>hoprift<span>✦</span></a>
          <div className="fine"><span>© Hoprift 2026</span><span>Free to play · No downloads</span></div>
        </div>
      </footer>
    )
}


export function Companion() {
    return <div className="hop-buddy" hidden>
    <button type="button" className="buddy-pet" aria-label="Say hi to Hop">
        <img alt="" draggable="false" />
        <svg aria-hidden="true"><use href="#spark"/></svg>
    </button>
    <div className="buddy-note" hidden>
        <span role="status"></span>
        <button type="button" aria-label="Hide Hop until you return to the top" title="Hide Hop until you return to the top">×</button>
    </div>
    </div>
}
