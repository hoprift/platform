import { available } from '../features/games/registry.ts'
import { Balance } from './pricing.tsx'

export function Catalog({ query, category, filter }: { query: string; category: string; filter: (value: string) => void }) {
    const term = query.trim().toLowerCase()
    const showToys = available('toypanic')
    const toys = showToys && (category === 'all' || category === 'party') && 'toy panic toypanic hide and seek party chase multiplayer teddy 4–9 players mouse and keyboard play preview'.includes(term)
    const playable = available('castaway')
    const castaway = (category === 'all' || category === 'survival') && 'castaway survival adventure island co-op coop canoe raft crafting glider 1–6 players mouse and keyboard play preview'.includes(term)
    const apex = (category === 'all' || category === 'racing') && 'arcade racing apex rush championship action classic garage rio leipzig savanna 1–6 players keyboard play preview'.includes(term)
    const riptide = (category === 'all' || category === 'shooter') && 'arena shooter riptide 2v2 duel free-for-all ffa shooting range momiji pelagos zephyr nordkai sirocco frostwerk cala sol 1–4 players mouse and keyboard play preview'.includes(term)
    return (
        <section className="wrap catalog" aria-label="Games">
          <div id="heading"><h2>Our games</h2><div data-balance><Balance /></div></div>
          <div className="game-browser">
            <div className="catalog-banner">
              <h1>All games</h1>
              <svg aria-hidden="true" viewBox="0 0 260 168" strokeWidth="5">
                <g transform="rotate(10 130 84)">
                  <path d="M56 103 83 80H172L200 103V139Q200 148 191 148H65Q56 148 56 139Z" fill="#ffdc39"/>
                  <path d="M56 103H200M56 132H200"/>
                  <rect x="142" y="71" width="31" height="17" rx="6" fill="#ff799d"/>
                  <path d="M96 90 81 48 95 43 112 90Z" fill="white"/>
                  <circle cx="82" cy="40" r="31" fill="#ffdc39"/>
                  <path d="M70 37v6m16-9v6M73 53q12 6 20-5"/>
                  <path d="M29 22 17 12M26 40 7 37M134 26l12-14M138 44l16-3"/>
                </g>
                <use href="#spark" x="195" y="18" width="59" height="59"/>
                <use href="#spark" x="4" y="97" width="32" height="32"/>
              </svg>
            </div>
            <div className="filter-row">
              <div className="game-filters" role="group" aria-label="Game category">
                <button type="button" data-filter="all" aria-pressed={category === "all"} onClick={() => filter("all")}>All</button>
                <button type="button" data-filter="racing" aria-pressed={category === "racing"} onClick={() => filter("racing")}>Racing</button>
                <button type="button" data-filter="shooter" aria-pressed={category === "shooter"} onClick={() => filter("shooter")}>Shooter</button>
                <button type="button" data-filter="survival" aria-pressed={category === "survival"} onClick={() => filter("survival")}>Survival</button>
                {showToys && <button type="button" data-filter="party" aria-pressed={category === "party"} onClick={() => filter("party")}>Party</button>}
              </div>
              <div data-balance><Balance /></div>
            </div>
          </div>
          <svg className="symbols" aria-hidden="true">
            <symbol id="players" viewBox="0 0 24 24">
              <circle cx="9" cy="8" r="4"/><path d="M2 21v-2q0-5 7-5t7 5v2M16 4a4 4 0 0 1 0 8m2 3q4 1 4 5v1"/>
            </symbol>
            <symbol id="keyboard" viewBox="0 0 24 24">
              <rect x="1" y="5" width="22" height="14" rx="3"/><path d="M5 9h.1M9.6 9h.1M14.2 9h.1M19 9h.1M5 12h.1M9.6 12h.1M14.2 12h.1M19 12h.1M8 15h8"/>
            </symbol>
          </svg>
          <div className="cards">
              <article hidden={!apex} id="apex" data-category="racing">
              <button type="button" data-play="apex" disabled>
                <div className="poster">
                  <img src={new URL('../assets/landing/apex-preview.webp', import.meta.url).href} alt="" loading="lazy" />
                  <video src={new URL('../assets/apex-preview.mp4', import.meta.url).href} preload="none" muted playsInline aria-hidden="true"></video>
                    <span className="genre">Arcade racing</span>
                  <h3>Apex <span>Rush</span></h3>
                </div>
                <div className="meta">
                  <div>
                      <span><svg aria-hidden="true"><use href="#players"/></svg>1–6 players</span>
                      <span><svg aria-hidden="true"><use href="#keyboard"/></svg>Keyboard</span>
                  </div>
                    <span className="play-game"><svg aria-hidden="true"><use href="#play"/></svg>Play</span>
                </div>
              </button>
              <button className="preview" aria-label="Preview Apex Rush" aria-pressed="false">Preview</button>
            </article>
              <article hidden={!riptide} id="riptide" data-category="shooter">
              <button type="button" data-play="riptide" disabled>
                <div className="poster">
                  <img src={new URL('../assets/landing/riptide-preview.webp', import.meta.url).href} alt="" loading="lazy" />
                  <video src={new URL('../assets/riptide-preview.mp4', import.meta.url).href} preload="none" muted playsInline aria-hidden="true"></video>
                    <span className="genre">Arena shooter</span>
                  <h3>Rip<span>tide</span></h3>
                </div>
                <div className="meta">
                  <div>
                      <span><svg aria-hidden="true"><use href="#players"/></svg>1–4 players</span>
                      <span><svg aria-hidden="true"><use href="#keyboard"/></svg>Mouse and keyboard</span>
                  </div>
                    <span className="play-game"><svg aria-hidden="true"><use href="#play"/></svg>Play</span>
                </div>
              </button>
              <button className="preview" aria-label="Preview Riptide" aria-pressed="false">Preview</button>
            </article>
            <article hidden={!castaway} id="castaway" data-category="survival">
              <button type="button" data-play={playable ? 'castaway' : undefined} disabled={playable}
                aria-label={playable ? undefined : 'Preview Castaway'}
                className={playable ? undefined : 'preview-card'} aria-pressed={playable ? undefined : false}>
                <div className="poster">
                  <img src={new URL('../assets/landing/beach.webp', import.meta.url).href} alt="" loading="lazy" />
                  <video src={new URL('../assets/castaway-preview.webm', import.meta.url).href} preload="none" muted playsInline aria-hidden="true"></video>
                  <span className="genre">{playable ? 'Survival adventure' : 'Survival · Sneak peek'}</span>
                  <h3>Cast<span>away</span></h3>
                </div>
                <div className="meta">
                  <div>
                    <span><svg aria-hidden="true"><use href="#players"/></svg>1–6 players</span>
                    <span><svg aria-hidden="true"><use href="#keyboard"/></svg>Mouse and keyboard</span>
                  </div>
                  <span className="play-game"><svg aria-hidden="true"><use href="#play"/></svg><span>{playable ? 'Play' : 'Preview'}</span></span>
                </div>
              </button>
              {playable && <button className="preview" aria-label="Preview Castaway" aria-pressed="false">Preview</button>}
            </article>
            {showToys && <article hidden={!toys} id="toypanic" data-category="party">
              <button type="button" data-play="toypanic" disabled>
                <div className="poster">
                  <img src={new URL('../assets/landing/toypanic-preview.png', import.meta.url).href} alt="" loading="lazy" />
                  <video src={new URL('../assets/toypanic-preview.webm', import.meta.url).href} preload="none" muted playsInline aria-hidden="true"></video>
                  <span className="genre">Party · Hide and seek</span>
                  <h3>Toy <span>Panic</span></h3>
                </div>
                <div className="meta">
                  <div>
                    <span><svg aria-hidden="true"><use href="#players"/></svg>4–9 players</span>
                    <span><svg aria-hidden="true"><use href="#keyboard"/></svg>Mouse and keyboard</span>
                  </div>
                  <span className="play-game"><svg aria-hidden="true"><use href="#play"/></svg>Play</span>
                </div>
              </button>
              <button className="preview" aria-label="Preview Toy Panic" aria-pressed="false">Preview</button>
            </article>}
          </div>
            <div id="empty" hidden={apex || riptide || castaway || toys}><p role="status">No games match your search.</p><a href="/games">Show all games</a></div>
        </section>
    )
}
