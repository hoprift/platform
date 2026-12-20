import { PlatformIcon } from '@hoprift/components/icons/platform'
import { studioOrigin } from '../features/studio/studio-origin.ts'
import { available } from '../features/games/registry.ts'
import { useRef, useState } from 'react'
import '../styles/world-effects.css'

export function Hero() {
    return (
        <section className="hero">
          <div className="wrap stage">
            <div className="copy">
              <h1>MAKE A<br />GAME!<svg aria-hidden="true" className="pad"><use href="#pad"/></svg></h1>
              <p>Describe your game in a prompt. AI builds it and Hoprift hosts it. Share a link and play with friends right away. No code or setup needed.</p>
              <div className="hero-actions"><a className="cta" href="/create">Get Started<svg aria-hidden="true"><use href="#arrow"/></svg></a><a href="/games">Explore games</a></div>
            </div>
            <div className="scene">
              <div className="power-ups" aria-hidden="true">
                <svg className="power-star" viewBox="0 0 80 80">
                  <path fill="#8452d5" d="M37 7Q41 1 45 9L54 26 74 30Q81 32 75 41L61 56 63 72Q62 79 55 76L39 66 18 74Q11 75 12 65L16 52 3 35Q0 24 11 24L27 23Z"/>
                  <path fill="#bf9aff" d="M37 5Q41 0 45 8L54 25 73 29Q80 31 73 37L58 50 61 66Q62 73 55 69L38 59 19 67Q12 69 14 61L19 44 5 31Q1 25 10 24L28 22Z"/>
                  <path stroke="white" d="M17 29L31 27 38 14"/>
                </svg>
                <svg className="power-gem" viewBox="0 0 80 80">
                  <path fill="#38c997" d="M5 30 21 9H59L75 30 40 73Z"/>
                  <path fill="#99ffe1" d="M5 30 21 9H59L75 30Z"/>
                  <path fill="#66efbb" d="M23 30 40 9 57 30 40 73Z"/>
                  <path fill="white" d="M23 30 40 9 57 30Z"/>
                </svg>
              </div>
              <svg className="orbit" aria-hidden="true" viewBox="0 0 700 650">
                <ellipse cx="350" cy="350" rx="365" ry="115" transform="rotate(-32 350 350)" strokeDasharray="10 13" strokeWidth="3"/>
                <g strokeWidth="8"><path d="M139 171l-41-34m29 64-56-8m102-49-18-43M580 441l43 14m-59 13 27 33"/></g>
              </svg>
              <svg className="spark s1"><use href="#spark"/></svg><svg className="spark s2"><use href="#spark"/></svg>
              <svg className="spark s3"><use href="#spark"/></svg><svg className="spark s4"><use href="#spark"/></svg>
              <button className="mascot" aria-label="Play with Hop">
                <span className="hop-art">
                  <img src={new URL('../assets/hop.webp', import.meta.url).href} alt="" fetchPriority="high" />
                  <span className="eye left"></span><span className="eye right"></span>
                </span>
              </button>
              <span className="hop-reply" role="status"></span>
            </div>
          </div>
          <div className="strip" aria-hidden="true"><div><svg><use href="#spark"/></svg>AI game creation<svg><use href="#spark"/></svg>Multiplayer<svg><use href="#spark"/></svg>No downloads<svg><use href="#spark"/></svg>Hosting included</div></div>
        </section>
    )
}

export function Creator() {
    const [idea, setIdea] = useState('')
    const studio = new URL('/', studioOrigin)
    if (idea) studio.searchParams.set('prompt', idea)
    return (
        <section className="wrap creator" aria-labelledby="create-title">
          <h2 id="create-title"><svg aria-hidden="true"><use href="#spark"/></svg>Get Started<svg aria-hidden="true"><use href="#spark"/></svg></h2>
          <div className="companion" data-mood="curious">
            <div aria-hidden="true">
              <img src={new URL('../assets/hop-player.webp', import.meta.url).href} alt="" />
              <img src={new URL('../assets/stories/maker.webp', import.meta.url).href} alt="" />
              <img src={new URL('../assets/hop.webp', import.meta.url).href} alt="" />
            </div>
            <p>What game would you love to play?</p>
          </div>
          <form className="idea">
            <textarea onInput={event => setIdea(event.currentTarget.value.trim())} rows={2} maxLength={500} aria-label="Your game idea" aria-describedby="demo-info" placeholder="Describe your game…"></textarea>
            <button className="cta" type="submit">Start <svg aria-hidden="true"><use href="#arrow"/></svg></button>
          </form>
          <div className="suggestions" role="group" aria-label="Try a game idea">
            <button type="button" data-idea="kart">🏎️ Multiplayer Kart Racing</button>
            <button type="button" data-idea="zombie">🧟 Zombie Survival</button>
            <button type="button" data-idea="island">🏝️ Island Adventure</button>
            <button type="button" data-idea="arena">⚔️ PvP Arena</button>
            <button type="button" data-idea="random">🎲 Surprise me</button>
          </div>
          <p id="demo-info">Solo demo · Your idea changes the scenery in Star Dash. <a href={studio.href}>Continue in Studio</a> to choose singleplayer or multiplayer.</p>
          <div className="star-dash" data-phase="idle" data-world="space">
            <svg className="skyline" aria-hidden="true" viewBox="0 0 960 300" preserveAspectRatio="none">
              <path fill="var(--ridge)" d="M0 180L110 70 170 150 220 118 360 245 540 170 650 222 770 85 848 164 960 90V300H0Z"/>
              <path fill="#fff" opacity=".8" d="M65 115L110 70 145 117 113 105 99 128 93 105ZM720 142L770 85 813 129 777 118 758 141 750 122Z"/>
              <path fill="var(--near)" d="M0 160Q90 148 230 225T570 240T960 190V300H0Z"/>
              <path fill="var(--deep)" d="M0 232Q180 194 365 270Q510 312 720 245T960 232V300H0Z"/>
            </svg>
            <div className="planet"></div>
            <PlatformIcon name="rocket" className="ship" />
            <button className="collect" type="button" aria-label="Collect star" hidden>
              <svg viewBox="0 0 52 52" aria-hidden="true"><path fill="var(--yellow)" d="M26 3 33 18 50 20 38 32 41 49 26 41 11 49 14 32 2 20 19 18Z"/><path d="M22 24v4m8-4v4" strokeWidth="3"/></svg>
            </button>
            <div className="dash-status" role="status">Star Dash</div>
            <button type="button" className="cta launch">Play demo</button>
          </div>
        </section>
    )
}

export function Journey() {
    return (
        <section className="journey" aria-labelledby="journey-title">
          <div className="wrap">
            <h2 id="journey-title">From prompt to party</h2>
            <ol>
              <li><span className="step-art" aria-hidden="true"></span>
                <h3>Describe it</h3><p>“A kart race for four friends on a floating island. Add a shortcut through the clouds!”</p>
              </li>
              <li><span className="step-art" aria-hidden="true"></span>
                <h3>AI builds it</h3><p>Try the first lap in your browser. Ask for bigger jumps or a tighter final turn.</p>
              </li>
              <li><span className="step-art" aria-hidden="true"></span>
                <h3>Play together</h3><p>Hoprift hosts the game. Share one invite link and meet your friends on the grid.</p>
              </li>
            </ol>
            <div className="lobby" aria-label="Example of friends joining a game">
              <span>Invite link sent</span>
              <div aria-hidden="true">
                <i className="player-avatar" data-color="gold"><svg><use href="#bunny"/></svg></i>
                <i className="player-avatar" data-color="pink"><svg><use href="#bunny"/></svg></i>
                <i className="player-avatar" data-color="mint"><svg><use href="#bunny"/></svg></i>
                <i className="player-avatar" data-color="violet"><svg><use href="#bunny"/></svg></i>
              </div>
              <strong>4/4 ready!</strong>
              <button type="button" aria-label="Replay invite animation" title="Replay animation">↻</button>
            </div>
          </div>
        </section>
    )
}

const locations = [
    { title: 'Shipwreck', game: 'Castaway', sky: '#8debd9',
      src: new URL('../assets/landing/beach.webp', import.meta.url).href,
      alt: 'The broken hull of a ship on a palm-lined beach', description: 'Make camp by the wreck or gather timber to build a raft with your crew.' },
    { title: 'Zephyr', game: 'Riptide', sky: '#ffcb9c',
      src: new URL('../assets/landing/zephyr.webp', import.meta.url).href,
      alt: 'Trams and a winged station clock above the clouds', description: 'Take cover behind the trams while your teammate climbs to the gallery.' },
    { title: 'Cairo', game: 'Apex Rush', sky: '#ffda70',
      src: new URL('../assets/landing/cairo.webp', import.meta.url).href,
      alt: 'A bend between sandstone pillars with pyramids on the horizon', description: 'Drift through the desert bends, then race past the stalls of the city bazaar.' },
    { title: 'Waterfall', game: 'Castaway', sky: '#92e6fb',
      src: new URL('../assets/landing/waterfall.webp', import.meta.url).href,
      alt: 'Two waterfalls spilling into a turquoise pool in the jungle', description: 'Fill up on fresh water. A scrap of red cloth marks a clue on Captain Mara’s trail.' },
    { title: 'Momiji', game: 'Riptide', sky: '#ffa591',
      src: new URL('../assets/landing/momiji.webp', import.meta.url).href,
      alt: 'A red pagoda and maple trees against a sunset sky', description: 'Circle the pagoda to break the line of sight or climb a pavilion for a better angle.' },
    { title: 'Rio', game: 'Apex Rush', sky: '#ffbe94',
      src: new URL('../assets/landing/rio.webp', import.meta.url).href,
      alt: 'The city skyline curves around a bay at sunset', description: 'Follow the beachfront past the towers, then climb into the hills.' },
    { title: 'Nordkai', game: 'Riptide', sky: '#98dfff',
      src: new URL('../assets/landing/nordkai.webp', import.meta.url).href,
      alt: 'Container cranes and a red lighthouse in a mountain harbor', description: 'Use the striped lighthouse to find your bearings between the docks.' },
    { title: 'Summit', game: 'Castaway', sky: '#b8deff',
      src: new URL('../assets/landing/summit.webp', import.meta.url).href,
      alt: 'A red flag on a snowy peak high above the forest', description: 'Pack crampons for the climb and a glider for the trip back to the coast.' },
    { title: 'Savanna', game: 'Apex Rush', sky: '#ffda70',
      src: new URL('../assets/landing/savanna.webp', import.meta.url).href,
      alt: 'A dirt road winding through sunlit red cliffs', description: 'Trace the bends around the sandstone cliffs. Watch for zebras out on the plain.' },
    { title: 'Frostwerk', game: 'Riptide', sky: '#bdbaff',
      src: new URL('../assets/landing/frostwerk.webp', import.meta.url).href,
      alt: 'A cable car crossing a snowy outpost under the northern lights', description: 'Duck into the orange corridors or take the open route under the cable cars.' },
    { title: 'Leipzig', game: 'Apex Rush', sky: '#abf2bf',
      src: new URL('../assets/landing/leipzig.webp', import.meta.url).href,
      alt: 'A wide boulevard running through Leipzig', description: 'Open up the throttle on the boulevard before the streets narrow in the old town.' },
    { title: 'Sirocco', game: 'Riptide', sky: '#ffacac',
      src: new URL('../assets/landing/sirocco.webp', import.meta.url).href,
      alt: 'Sandstone arches and palms around a fountain', description: 'Cross the fountain plaza or slip through the shaded arches on the flank.' },
]

export function Worlds() {
    const [active, select] = useState(0)
    const [loaded, setLoaded] = useState<Set<string>>(() => new Set())
    return (
        <section className="worlds feature" aria-labelledby="world-title">
          <div className="world-scenery" aria-hidden="true">
            <div>{locations.map(({ title, sky, src }, index) =>
              <div key={title} className={index === active ? 'current' : undefined}
                style={{ backgroundColor: sky, backgroundImage: loaded.has(title) ? 'url("' + src + '")' : undefined }} />
            )}</div>
          </div>
          <div className="wrap world-header">
            <div>
              <div className="eyebrow">Islands, tracks &amp; arenas</div>
              <h2 id="world-title">Explore the<br /><em>worlds.</em></h2>
            </div>
            <img className="race-hop" src={new URL('../assets/stories/racer.webp', import.meta.url).href} loading="lazy" alt="Hop waving the checkered flag" />
            <div className="world-controls">
              <button aria-label="Previous world" aria-controls="world-strip"><svg><use href="#arrow"/></svg></button>
              <button aria-label="Next world" aria-controls="world-strip"><svg><use href="#arrow"/></svg></button>
            </div>
          </div>
          <div className="world-strip" id="world-strip" tabIndex={0} role="group" aria-label={locations.length + ' game locations'}
            onScroll={({ currentTarget: strip }) => {
              const [first, second] = strip.querySelectorAll('figure')
              const stride = second.offsetLeft - first.offsetLeft
              if (!stride) return
              const end = strip.scrollWidth - strip.clientWidth
              select(strip.scrollLeft >= end - 2 ? locations.length - 1 : Math.max(0, Math.round(strip.scrollLeft / stride)))
            }}>
            {locations.map(({ title, game, description, src, alt }, index) => (
              <figure key={title} data-game={game}>
                <img loading="lazy" src={src} alt={alt} onLoad={() => setLoaded(current => new Set(current).add(title))} />
                <figcaption><span>{game}</span><h3>{title}</h3><p>{description}</p></figcaption>
                <button type="button" className="world-pin" aria-label={'Set ' + title + ' as backdrop'}
                  title={'Set ' + title + ' as backdrop'} aria-pressed={active === index} onClick={() => select(index)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/>
                    <circle cx="12" cy="10" r="3"/>
                  </svg>
                </button>
              </figure>
            ))}
          </div>
        </section>
    )
}

export function Spotlights() {
    const trailer = useRef<HTMLDialogElement>(null)
    function watchTrailer() {
        const dialog = trailer.current!
        const video = dialog.querySelector('video')!
        dialog.showModal()
        video.currentTime = 0
        void video.play().catch(() => { /* Native controls remain available. */ })
    }
    return (
        <section className="spreads feature" aria-label="Game spotlights">
          <div className="spread">
            <img loading="lazy" src={new URL('../assets/landing/apex-panorama.webp', import.meta.url).href} alt="A red Apex Rush coupe drifting beside the water" />
            <div className="wrap">
              <div className="eyebrow">Apex Rush · Arcade racing</div>
              <h2>Chase the<br /><em>apex.</em></h2>
              <p>Race from Rio to the Moon across 21 tracks. Throw items in Action mode or bring five friends along for a championship.</p>
              <button className="cta" type="button" data-play="apex" disabled><svg aria-hidden="true"><use href="#play"/></svg>Play Apex Rush</button>
            </div>
          </div>
          <div className="spread">
            <img loading="lazy" src={new URL('../assets/landing/riptide-panorama.webp', import.meta.url).href} alt="Red gates and maple trees in the Momiji arena" />
            <div className="wrap">
              <div className="eyebrow">Riptide · Arena shooter</div>
              <h2>Hold the<br /><em>angle.</em></h2>
              <p>Warm up on moving targets in Cala Sol. Then duel under the gates of Momiji or team up for a 2v2 in Zephyr.</p>
              <button className="cta" type="button" data-play="riptide" disabled><svg aria-hidden="true"><use href="#play"/></svg>Play Riptide</button>
            </div>
          </div>
          <div className="spread island">
            <img loading="lazy" src={new URL('../assets/landing/castaway-panorama.webp', import.meta.url).href} alt="A raft beside a palm shelter and campfire on the beach at sunset" />
            <div className="wrap">
              <div className="eyebrow">Castaway · Co-op survival</div>
              <h2>Stay or<br /><em>escape?</em></h2>
              <p>Paddle between three islands in search of a missing captain. Build a raft to get home or turn your camp into a home for six.</p>
              {available('castaway')
                ? <button className="cta" type="button" data-play="castaway" disabled><svg aria-hidden="true"><use href="#play"/></svg>Play Castaway</button>
                : <button className="cta" type="button" onClick={watchTrailer} aria-haspopup="dialog"><svg aria-hidden="true"><use href="#play"/></svg>Preview Castaway</button>}
            </div>
          </div>
          <dialog className="island-trailer" ref={trailer} aria-label="Castaway preview"
            onClose={event => event.currentTarget.querySelector('video')!.pause()}>
            <button type="button" onClick={() => trailer.current?.close()}>Close ×</button>
            <video src={new URL('../assets/castaway-preview.webm', import.meta.url).href} controls muted playsInline preload="none" />
          </dialog>
        </section>
    )
}

export function Friends() {
    function openSocial() {
        const trigger = document.querySelector<HTMLButtonElement>('.social-floating')
            ?? document.querySelector<HTMLButtonElement>('.account-button')
        trigger?.click()
    }

    return (
        <section className="wrap friends" aria-labelledby="friends-title">
          <div className="versus" aria-hidden="true">
            <div className="duelist"><img loading="lazy" src={new URL('../assets/frost.webp', import.meta.url).href} alt="" /><span>P1</span></div>
            <div className="duelist"><img loading="lazy" src={new URL('../assets/momiji.webp', import.meta.url).href} alt="" /><span>P2</span></div>
            <b>
              <svg viewBox="0 0 120 120">
                <path fill="var(--yellow)" strokeWidth="3" d="M60 4 72 22 94 13 95 36 117 42 104 61 116 80 94 85 91 108 71 99 57 117 46 98 24 106 24 84 3 76 17 58 5 38 28 34 31 12 49 22Z"/>
              </svg>
              VS
            </b>
          </div>
          <div>
            <div className="eyebrow">Hoprift Social</div>
            <h2 id="friends-title">Party up.</h2>
            <ol>
              <li>
                <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="9" cy="8" r="4"/><path d="M2 21v-2a7 5 0 0 1 14 0v2M19 6v6m-3-3h6"/></svg>
                <span>Find friends and see who’s online.</span>
              </li>
              <li>
                <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M10 14l4-4m-3-3 3-3a4.25 4.25 0 0 1 6 6l-3 3m-4 4-3 3a4.25 4.25 0 0 1-6-6l3-3"/></svg>
                <span>Create a party for up to six. Invite friends directly or send a party link.</span>
              </li>
              <li>
                <svg aria-hidden="true" viewBox="0 0 24 24"><use href="#play"/></svg>
                <span>The leader picks a game and hits <strong>Play together</strong>. It opens for everyone.</span>
              </li>
            </ol>
            <button type="button" className="cta" aria-haspopup="dialog" onClick={openSocial}>
              Open Social<svg aria-hidden="true"><use href="#arrow"/></svg>
            </button>
          </div>
        </section>
    )
}

export function Challenge() {
    return (
        <section className="challenge" aria-labelledby="test-title">
          <div className="wrap">
            <div>
              <div className="eyebrow">Mini game · No sign-in needed</div>
              <h2 id="test-title">Hop’s<br /> Reflex Rush</h2>
              <p>Start the round, then wait for green. As soon as Hop jumps and you see “Go!”, tap the pad or press Space. Can you beat 250 ms?</p>
              <p className="record">Best on this device <strong>–</strong></p>
            </div>
            <button className="machine" data-phase="idle" aria-describedby="controls">
              <span className="pixel-hop" aria-hidden="true"><i></i><i></i><b></b></span>
              <span className="signal" aria-live="polite">Start</span>
              <span id="controls">Click, tap or press Space</span>
            </button>
          </div>
        </section>
    )
}
