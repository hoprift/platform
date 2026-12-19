import './companion.css'
import { sound } from './sound.js'

const buddy = document.createElement('div')
buddy.className = 'hop-buddy'
buddy.hidden = true
buddy.innerHTML = `
    <button type="button" class="buddy-pet" aria-label="Say hi to Hop">
        <img alt="" draggable="false">
        <svg aria-hidden="true"><use href="#spark"/></svg>
    </button>
    <div class="buddy-note" hidden>
        <span role="status"></span>
        <button type="button" aria-label="Hide Hop until you return to the top" title="Hide Hop until you return to the top">×</button>
    </div>`
const pet = buddy.querySelector('.buddy-pet')
const art = pet.querySelector('img')
art.src = document.querySelector('.mascot img').src
const note = buddy.querySelector('.buddy-note')
const line = note.querySelector('span')
const hide = note.querySelector('button')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const home = document.querySelector('nav a[href="#start"]')
document.body.append(buddy)

let timer
let resting = false
let jump
function quiet() {
    clearTimeout(timer)
    note.hidden = true
    line.textContent = ''
}

// Give the full-size illustrations the stage when they scroll into view.
const visible = new Set()
const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target)
        else visible.delete(target)
        if (isIntersecting && target.matches('.hero')) resting = false
    }
    buddy.hidden = resting || visible.size > 0
    if (buddy.hidden) quiet()
})
document.querySelectorAll('.hero, .creator .companion, .race-hop').forEach(el => observer.observe(el))
hide.onclick = () => {
    resting = buddy.hidden = true
    quiet()
}

function react(message, spin) {
    if (buddy.hidden || !home.hasAttribute('aria-current')) return
    clearTimeout(timer)
    note.hidden = false
    line.textContent = message
    timer = setTimeout(() => {
        if (!hide.matches(':focus')) quiet()
    }, 4200)
    if (reduced.matches) return
    jump?.cancel()
    jump = art.animate([
        { transform: 'scale(1.16,.78)' },
        { transform: `translateY(-46%) rotate(${spin ? -180 : -20}deg)`, offset: .46 },
        { transform: `rotate(${spin ? -360 : 0}deg)` }
    ], { duration: spin ? 640 : 460, easing: 'ease-in-out' })
}

const tips = [
    ['.idea-generator', 'Give me the weirdest rule you can find!'],
    ['.catalog', 'Try Preview for a sneak peek!'],
    ['.worlds', 'Count the zebras in Savanna!'],
    ['.spreads', 'I brake for shortcuts. Sometimes.'],
    ['.friends', 'Last one in the party picks the game!'],
    ['#rankings', 'Save a spot for me on the podium!'],
    ['.challenge', 'Wait for green. Don’t blink!'],
    ['footer', 'Race you back to the top!'],
]
let taps = 0
pet.onclick = () => {
    const section = document.elementFromPoint(innerWidth / 2, innerHeight * .55)?.closest('section, footer')
    const tip = tips.find(([selector]) => section?.matches(selector))?.[1]
    taps = taps % 3 + 1
    sound(taps === 3 ? 'spin' : 'hop')
    react([tip || 'Got room for a co-pilot?', 'One more tap for a flip!', 'Ten out of ten. Stuck the landing!'][taps - 1], taps === 3)
}
const reactions = {
    sunset: 'Hot paws! Who packed the sunscreen?',
    island: 'I’ll bring the coconut power-ups!',
    space: 'I can jump SO high out here!',
    ice: 'No brakes. Just vibes and ice.',
}
document.addEventListener('hoprift:shuffle', event => {
    react(reactions[event.detail.world] || 'I call player two!', true)
})
document.addEventListener('pointerdown', event => {
    if (!note.hidden && !buddy.contains(event.target)) quiet()
})
buddy.onkeydown = event => {
    if (event.key === 'Escape') {
        pet.focus()
        quiet()
    }
}
hide.onblur = quiet

window.addEventListener('pointermove', event => {
    if (buddy.hidden || !home.hasAttribute('aria-current') || reduced.matches || event.pointerType !== 'mouse') return
    art.style.setProperty('--look', (event.clientX / innerWidth - 1) * 15 + 'deg')
}, { passive: true })
