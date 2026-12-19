import './generator.css'
import { sound } from './sound.js'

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
const selected = options.map(items => items[0])
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const section = document.createElement('section')
section.className = 'wrap idea-generator'
section.setAttribute('aria-labelledby', 'generator-title')
section.innerHTML = `
    <h2 id="generator-title">Game Idea Generator</h2>
    <p>Lock your favorites and shuffle the rest.</p>
    <div class="idea-reels">
        ${labels.map(label => `
            <button type="button" aria-pressed="false">
                <span class="reel-label">${label}
                    <svg aria-hidden="true" viewBox="0 0 24 24">
                        <rect x="5" y="10" width="14" height="11" rx="3"/>
                        <path d="M8 10V7a4 4 0 0 1 8 0v3"/>
                    </svg>
                </span>
                <span class="reel-window" aria-hidden="true"></span>
            </button>`).join('')}
    </div>
    <p class="idea-result" role="status"></p>
    <div class="generator-actions">
        <button type="button" class="cta shuffle-idea">
            <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 5h2c6 0 7 14 14 14h2m-4-4 4 4-4 4M3 19h2q2 0 4-3m6-9q2-2 4-2h2m-4-4 4 4-4 4"/></svg>
            <span>Shuffle</span>
        </button>
        <button type="button" class="cta use-idea">Use this idea <svg aria-hidden="true"><use href="#arrow"/></svg></button>
    </div>`
document.querySelector('.creator').after(section)
const reels = [...section.querySelectorAll('.idea-reels button')]
const result = section.querySelector('.idea-result')
const shuffle = section.querySelector('.shuffle-idea')
const useIdea = section.querySelector('.use-idea')

function slot([icon, title]) {
    const item = document.createElement('span')
    item.className = 'reel-item'
    const art = document.createElement('span')
    art.textContent = icon
    item.append(art, title)
    return item
}

function locked(button) {
    return button.getAttribute('aria-pressed') === 'true'
}

function display() {
    reels.forEach((button, i) => {
        button.setAttribute('aria-label', `Lock ${labels[i]} · ${selected[i][1]}`)
        button.querySelector('.reel-window').replaceChildren(slot(selected[i]))
    })
    result.textContent = `${selected[0][2]} ${selected[1][2]}. ${selected[2][2]}`
}
display()

for (const button of reels) {
    button.onclick = () => {
        if (section.ariaBusy === 'true') return
        button.setAttribute('aria-pressed', String(!locked(button)))
        shuffle.querySelector('span').textContent = reels.every(locked) ? 'Unlock all' : 'Shuffle'
        sound('tap')
    }
}

shuffle.onclick = async () => {
    if (section.ariaBusy === 'true') return
    if (reels.every(locked)) {
        for (const button of reels) button.setAttribute('aria-pressed', 'false')
        shuffle.querySelector('span').textContent = 'Shuffle'
        return
    }
    section.ariaBusy = 'true'
    sound('spin')
    const spins = []
    reels.forEach((button, i) => {
        if (locked(button)) return
        const items = options[i]
        const old = selected[i]
        const index = (items.indexOf(old) + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length
        selected[i] = items[index]
        if (reduced.matches) return
        const strip = document.createElement('span')
        strip.className = 'reel-strip'
        strip.append(slot(old), slot(items[(index + 2) % items.length]), slot(items[(index + 1) % items.length]), slot(selected[i]))
        button.querySelector('.reel-window').replaceChildren(strip)
        const animation = strip.animate({ transform: ['translateY(0)', 'translateY(-300%)'] },
            { duration: 460 + i * 145, easing: 'cubic-bezier(.25,.05,.22,1.08)', fill: 'forwards' })
        spins.push(animation.finished)
    })
    await Promise.allSettled(spins)
    display()
    section.ariaBusy = 'false'
    section.dispatchEvent(new CustomEvent('hoprift:shuffle', {
        bubbles: true, detail: { prompt: result.textContent, world: selected[1][3] },
    }))
}

useIdea.onclick = () => {
    if (section.ariaBusy === 'true') return
    const field = document.querySelector('.idea textarea')
    field.value = result.textContent
    field.dispatchEvent(new Event('input', { bubbles: true }))
    field.focus({ preventScroll: true })
    field.setSelectionRange(field.value.length, field.value.length)
    field.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'instant' : 'smooth' })
}
