import { useState } from 'react'
import { available } from '../features/games/registry.ts'

export function Workshop() {
    return (
        <section className="workshop feature" aria-labelledby="studio-title">
          <div className="wrap">
            <div className="studio-header">
              <div>
                <div className="eyebrow">Technology</div>
                <h1 id="studio-title">Behind the<br /><em>games.</em></h1>
              </div>
              <img src={new URL('../assets/stories/maker.webp', import.meta.url).href} alt="Hop working on a laptop" loading="lazy" />
            </div>
            <div className="studio-controls" role="group" aria-label="Choose a studio view">
              <button aria-pressed="true" aria-controls="kern-shot">Kern Engine</button>
              <button aria-pressed="false" aria-controls="physics-shot">Physics lab</button>
              <button aria-pressed="false" aria-controls="island-shot">Castaway co-op</button>
              <button aria-pressed="false" aria-controls="forma-shot">Forma Studio</button>
              <button aria-pressed="false" aria-controls="model-shot">Model detail</button>
              <button aria-pressed="false" aria-controls="map-shot">Building Momiji</button>
            </div>
            <div className="studio-view" id="kern-shot">
              <button className="zoom" aria-label="Enlarge Kern Playground screenshot"><img src={new URL('../assets/stories/playground.webp', import.meta.url).href} loading="lazy" alt="Kern Playground with its simulation inspector, a red car and a village square" /></button>
              <div><h3>Tune the jump.</h3>
                <p>How far can you leap from a standing start? In Kern Playground we can switch movement profiles, try a double jump and pause in midair to check the landing.</p>
                <p>Kern runs the physics in Rust through WebAssembly. As Three.js draws the scene, the Playground can adjust the resolution to keep frames on time.</p>
              </div>
            </div>
            <div className="studio-view" id="physics-shot" hidden>
              <button className="zoom" aria-label="Enlarge Kern physics sandbox"><img src={new URL('../assets/stories/kern-sandbox.jpg', import.meta.url).href} loading="lazy" alt="A red car facing nine colored crates beside a ramp in Kern’s physics sandbox" /></button>
              <div><h3>Crash on repeat.</h3>
                <p>Drive into the front row and watch the crates scatter. Step through the collision one tick at a time to see which crate moves first.</p>
                <p>Kern can also simulate grabbing, carrying and throwing objects. We can replay the same inputs in an automated test and check where every object lands.</p>
              </div>
            </div>
            <div className="studio-view" id="island-shot" hidden>
              <button className="zoom" aria-label="Enlarge Castaway co-op screenshot"><img src={new URL('../assets/stories/castaway-shore.jpg', import.meta.url).href} loading="lazy" alt="Two explorers gathering supplies on a palm-lined beach in Castaway" /></button>
              <div><h3>Whose rock is it?</h3>
                <p>Pick up a stone in Castaway and it disappears from the beach for everyone. It goes into your backpack. Drop it in a camp chest and the whole crew can use it.</p>
                <p>The server tracks shared supplies. On each player’s device, Kern checks movement 60 times a second against Forma’s terrain and the structures you build.</p>
              </div>
            </div>
            <div className="studio-view" id="forma-shot" hidden>
              <button className="zoom" aria-label="Enlarge Forma Studio screenshot"><img src={new URL('../assets/stories/forma.webp', import.meta.url).href} loading="lazy" alt="Forma Studio’s model editor with the red Sole Scooter and paint controls" /></button>
              <div><h3>Piece by piece.</h3>
                <p>Look at the mirrors, wheels and seat of the Sole Scooter. Each starts as an editable part in Forma Studio, our 3D editor for browser games.</p>
                <p>We can adjust the silhouette, try a different paint color and place the finished model in a scene. The same library supplies the props along the tracks in Apex Rush.</p>
              </div>
            </div>
            <div className="studio-view" id="model-shot" hidden>
              <button className="zoom" aria-label="Enlarge scooter comparison"><img src={new URL('../assets/stories/detail.webp', import.meta.url).href} loading="lazy" alt="Three versions of the same scooter with progressively fewer triangles" /></button>
              <div><h3>Count the triangles.</h3>
                <p>At the far end of a street, you can barely see the rims. Why draw every edge? Forma lets us compare three levels of detail side by side.</p>
                <p>Follow the front wheel from left to right. We simplify the geometry while keeping the outline recognizable at speed.</p>
              </div>
            </div>
            <div className="studio-view" id="map-shot" hidden>
              <div className="build-stages">
                <button className="zoom" aria-label="Enlarge Momiji development view">
                  <img src={new URL('../assets/stories/momiji-111.webp', import.meta.url).href} loading="lazy" alt="The first layout of Momiji with simple blocks" hidden />
                  <img src={new URL('../assets/stories/momiji-113.webp', import.meta.url).href} loading="lazy" alt="Momiji with the pagoda and torii gate in place" hidden />
                  <img src={new URL('../assets/stories/momiji-115.webp', import.meta.url).href} loading="lazy" alt="Momiji with autumn trees and warm light" />
                </button>
                <div role="group" aria-label="Momiji development stage">
                  <button aria-pressed="false">01 Layout</button>
                  <button aria-pressed="false">02 Landmarks</button>
                  <button aria-pressed="true">03 Color</button>
                </div>
              </div>
              <div><h3>From blocks to autumn.</h3>
                <p>Switch between the three stages of Riptide’s Momiji arena. The first pass is all about routes, cover and sightlines.</p>
                <p>Next comes the pagoda, a landmark you can spot across the map. The final pass fills the perimeter with red and orange foliage.</p>
              </div>
            </div>
            <dialog className="viewer" aria-label="Studio image"><button aria-label="Close image">×</button><img alt="" /></dialog>
          </div>
        </section>
    )
}

export function Story() {
    return (
        <section className="story">
          <div className="wrap">
            <div>
              <div className="eyebrow">About Hoprift</div>
              <div className="teaser">
                <h2>Hey, I’m Hop!</h2>
                <p>I’m the Hoprift mascot. I’m quick off the starting line, a little too brave in the last turn and always up for a rematch.</p>
                <a className="cta" href="/about">About us<svg aria-hidden="true"><use href="#arrow"/></svg></a>
              </div>
              <div className="about-only">
                <h1>We’re Hoprift.</h1>
                <p>You’ve got ten minutes, your best friend is online and there’s just enough time for one more round. That’s the moment we’re building Hoprift for.</p>
                <a className="cta" href="/games"><svg aria-hidden="true"><use href="#play"/></svg>Explore games</a>
                <a className="tech-link" href="/technology">Explore our technology ↗</a>
              </div>
            </div>
            <div className="portrait">
              <svg aria-hidden="true"><use href="#spark"/></svg>
              <img loading="lazy" src={new URL('../assets/hop-player.webp', import.meta.url).href} alt="Hop playing with a yellow controller" />
              <svg aria-hidden="true"><use href="#spark"/></svg>
            </div>
          </div>
        </section>
    )
}

export function Principles() {
    return (
        <section className="wrap about-only principles">
          <h2>How we play.</h2>
          <div className="values">
            <div><svg aria-hidden="true"><use href="#pad"/></svg><h3>In your browser</h3>
              <p>Start a race in Apex Rush or pick an arena in Riptide. All you need is a free account, a desktop browser, a keyboard and a mouse.</p></div>
            <div><svg aria-hidden="true"><use href="#players"/></svg><h3>Together</h3>
              <p>Open Hoprift Social to see who’s online. Start a party and invite friends from your list or share a party link.</p></div>
            <div><svg aria-hidden="true"><use href="#heart"/></svg><h3>On island time</h3>
              <p>In Castaway, our new survival game, yesterday’s racing rivals can share a camp, paddle between islands and build a raft to get home.</p></div>
          </div>
          <div className="meet">
            <img src={new URL('../assets/hop.webp', import.meta.url).href} alt="" loading="lazy" />
            <div><h2>Meet Hop.</h2><p>Recognize those ears from our logo? Hop wears headphones for the roar of the engines and reckons you can’t beat 250 milliseconds in Reflex Rush. Prove him wrong.</p>
            <a className="cta" href="/reflex">Challenge Hop<svg aria-hidden="true"><use href="#arrow"/></svg></a></div>
          </div>
        </section>
    )
}

export function Guide() {
    return (
        <section className="guide wrap">
          <div className="guide-intro">
            <div>
              <div className="eyebrow">How it works</div>
              <h1>Ready, set,<br /><em>play!</em></h1>
              <p>Start with a game idea. End with a link your friends can open in their browser.</p>
              <a className="cta" href="/games"><svg aria-hidden="true"><use href="#play"/></svg>Explore games</a>
            </div>
            <div className="cabinet" aria-hidden="true">
              <div className="screen"><svg><use href="#bunny"/></svg><b>PRESS START</b></div>
              <div className="gamepad"><i></i><b>Hoprift</b><span></span></div>
            </div>
          </div>
          <ol className="steps">
            <li><span>01</span><h2>Write a prompt</h2><p>Tell the AI what you want to play. Try “Make a kart race for four friends on a floating island with giant jumps.”</p><a href="/create">Get Started ↗</a></li>
            <li><span>02</span><h2>Play a round</h2><p>Try the game in your browser. Want bigger jumps or a shortcut through the clouds? Ask the AI to change it.</p><a href="/games">Explore games ↗</a></li>
            <li><span>03</span><h2>Invite friends</h2><p>Hoprift takes care of hosting. Send your friends the link and jump into a match together. No installs or server setup.</p><a href="/reflex">Warm up first ↗</a></li>
          </ol>
        </section>
    )
}

const questions = [
    ["Do I need an account?","You can browse the games and try Reflex Rush without signing in. Create a free Hoprift account to play Apex Rush or Riptide and save your progress."],
    ["What do I need to play?","Use a desktop browser with WebGL 2 and a keyboard. For Riptide, you’ll also need a mouse. Reflex Rush works on touchscreens too."],
    ["How do I play with friends?","Open Social and select Create party. Invite friends or copy the party link, choose a game and select Play together. Apex Rush supports up to six drivers and Riptide supports two to four players."],
    ["Where do I choose a map or mode?","Launch Apex Rush or Riptide in this tab. Pick a track or arena and set the rules in the game menu."],
    ["Can I play Castaway?", available('castaway')
        ? "Yes. Open Castaway from Games and start an island. Play solo or press F4 to invite up to five friends through Social. The host keeps the island save."
        : "Castaway is in preview. Visit Games to watch the trailer. The full adventure is designed for solo play or a crew of up to six explorers."],
    ["Where can I see my scores?","Open your profile to compare your game stats. Select a game’s details to see its leaderboard. Your Reflex Rush best stays in this browser."],
]

function Question({ index }: { index: number }) {
    const [open, setOpen] = useState(index === 0)
    const [question, answer] = questions[index]
    const id = 'answer-' + index
    return <div className="question">
        <button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
            {question}<i aria-hidden="true" />
        </button>
        <div className="answer" id={id} inert={!open}><div><p>{answer}</p></div></div>
    </div>
}

export function Faq() {
    return <section className="wrap faq">
        <h2>Questions?</h2>
        <div>{questions.map(([label], index) => <Question key={label} index={index} />)}</div>
    </section>
}
