import '../../styles/generator.css'
import { useLayoutEffect, useRef, useState } from 'react'
import { sound } from '../../lib/sound.ts'

const genres = [
    ['🏎️', 'Kart racing', 'Race your friends in tiny karts'],
    ['👻', 'Ghost hunt', 'Catch all the runaway ghosts'],
    ['🛹', 'Skate jam', 'Chain tricks for the highest score'],
    ['🏴‍☠️', 'Treasure hunt', 'Find three hidden treasure chests'],
    ['🥊', 'Party brawl', 'Knock your rivals out of the ring'],
    ['🍕', 'Pizza rush', 'Deliver hot pizzas against the clock'],
    ['🐉', 'Dragon dash', 'Fly a dragon through a maze of hoops'],
    ['🛸', 'UFO rescue', 'Beam up the last five stranded cows'],
]
const worlds = [
    ['🌋', 'Volcano isle', 'on a lava-covered island', 'sunset'],
    ['🪐', 'Saturn', 'on the rings of Saturn', 'space'],
    ['🌵', 'Cactus canyon', 'in a desert full of giant cacti', 'sunset'],
    ['🍧', 'Sorbet slopes', 'on a mountain of strawberry ice cream', 'ice'],
    ['🌴', 'Palm beach', 'on a tropical beach', 'island'],
    ['🏙️', 'Neon city', 'above the rooftops of a city in space', 'space'],
    ['❄️', 'Frost fort', 'inside a frozen snow castle', 'ice'],
    ['🦕', 'Dino valley', 'in a jungle filled with dinosaurs', 'island'],
]
const twists = [
    ['🐔', 'Chicken crew', 'Everyone plays as a chicken!'],
    ['🫧', 'Bubble trap', 'Every ten seconds, a random player gets trapped in a bubble.'],
    ['🍌', 'Banana trail', 'Players leave a trail of slippery banana peels.'],
    ['🐌', 'Slow motion', 'Every jump slows down time for everyone.'],
    ['🧲', 'Magnets', 'Players pull each other closer like magnets.'],
    ['🎈', 'Balloon mode', 'Hold jump to inflate like a balloon and float away.'],
    ['🔀', 'Body swap', 'Players swap places whenever a bell rings.'],
    ['🪩', 'Disco fever', 'When the music stops, the last player to freeze loses a life.'],
]
const options = [genres, worlds, twists]

const labels = ['Genre', 'World', 'Twist']

export function IdeaGenerator() {
    const [locked, setLocked] = useState(labels.map(() => false))
    const [selected, select] = useState(options.map(items => items[0]))
    const [next, setNext] = useState<string[][] | null>(null)
    const section = useRef<HTMLElement>(null)
    const prompt = selected[0][2] + ' ' + selected[1][2] + '. ' + selected[2][2]
    const allLocked = locked.every(Boolean)

    function shuffle() {
        if (next) return
        if (allLocked) return setLocked(labels.map(() => false))
        sound('spin')
        setNext(options.map((items, i) => {
            if (locked[i]) return selected[i]
            const offset = 1 + Math.floor(Math.random() * (items.length - 1))
            return items[(items.indexOf(selected[i]) + offset) % items.length]
        }))
    }

    useLayoutEffect(() => {
        if (!next) return
        const strips = section.current!.querySelectorAll<HTMLElement>('.reel-strip')
        const animations = matchMedia('(prefers-reduced-motion: reduce)').matches ? [] :
            Array.from(strips, strip => strip.animate({ transform: ['translateY(0)', 'translateY(-300%)'] },
                { duration: 460 + Number(strip.dataset.index) * 145, easing: 'cubic-bezier(.25,.05,.22,1.08)', fill: 'forwards' }))
        let active = true
        Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
            if (!active) return
            select(next)
            setNext(null)
            document.dispatchEvent(new CustomEvent('hoprift:shuffle', { detail: { world: next[1][3] } }))
        })
        return () => {
            active = false
            animations.forEach(animation => animation.cancel())
        }
    }, [next])

    function usePrompt() {
        if (next) return
        const field = document.querySelector<HTMLTextAreaElement>('.idea textarea')!
        field.value = prompt
        field.dispatchEvent(new Event('input', { bubbles: true }))
        field.focus({ preventScroll: true })
        field.setSelectionRange(prompt.length, prompt.length)
        field.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    }

    return <section ref={section} aria-busy={!!next} className="wrap idea-generator" aria-labelledby="generator-title">
    <h2 id="generator-title">Game Idea Generator</h2>
    <p>Lock your favorites and shuffle the rest.</p>
    <div className="idea-reels">
        {labels.map((label, i) => (
            <button key={label} type="button" aria-pressed={locked[i]}
                aria-label={'Lock ' + label + ' · ' + selected[i][1]} onClick={() => {
                    if (next) return
                    setLocked(locked.map((value, index) => i === index ? !value : value))
                    sound('tap')
                }}>
                <span className="reel-label">{label}
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                        <rect x="5" y="10" width="14" height="11" rx="3"/>
                        <path d="M8 10V7a4 4 0 0 1 8 0v3"/>
                    </svg>
                </span>
                <span className="reel-window" aria-hidden="true">
                    {next && !locked[i] ? <span className="reel-strip" data-index={i}>
                        {[selected[i], options[i][2], options[i][1], next[i]].map(([icon, title], index) =>
                            <span className="reel-item" key={index}><span>{icon}</span>{title}</span>)}
                    </span> : <span className="reel-item"><span>{selected[i][0]}</span>{selected[i][1]}</span>}
                </span>
            </button>))}
    </div>
    <p className="idea-result" role="status">{prompt}</p>
    <div className="generator-actions">
        <button type="button" className="cta shuffle-idea" onClick={shuffle}>
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h2c6 0 7 14 14 14h2m-4-4 4 4-4 4M3 19h2q2 0 4-3m6-9q2-2 4-2h2m-4-4 4 4-4 4"/></svg>
            <span>{allLocked ? 'Unlock all' : 'Shuffle'}</span>
        </button>
        <button type="button" className="cta use-idea" onClick={usePrompt}>Use this idea <svg aria-hidden="true"><use href="#arrow"/></svg></button>
    </div>
    </section>
}
