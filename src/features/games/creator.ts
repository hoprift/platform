import { subscribeNavigation } from '../../app/navigation.ts'
const creator = document.querySelector<HTMLElement>('.creator')!
const form = creator.querySelector('form')!
const field = form.querySelector('textarea')!
const stage = creator.querySelector<HTMLElement>('.star-dash')!
const status = stage.querySelector<HTMLElement>('.dash-status')!
const launch = stage.querySelector<HTMLElement>('.launch')!
const star = stage.querySelector<HTMLElement>('.collect')!
const ship = stage.querySelector<HTMLElement>('.ship')!
const companion = creator.querySelector<HTMLElement>('.companion')!
const speech = companion.querySelector('p')!
const greeting = speech.textContent
const prompts: Record<string, string> = {
    kart: 'Race four karts around a floating island at sunset. Add a shortcut through the clouds!',
    zombie: 'Survive waves of zombies with friends in a snowy city. Find supplies before nightfall.',
    island: 'Explore a tropical island, sail between coves and hunt for hidden treasure.',
    arena: 'Build a PvP arena in space with low gravity, jump pads and laser swords.',
}
const surprises = [
    'Race penguins across an ice lake with cracking paths and fish power-ups.',
    'Dodge lava with a jetpack and rescue stranded robots before the volcano erupts.',
    'Fly through space with a crew of cats and catch runaway satellites.',
    'Build a treehouse on a jungle island and defend it from flying coconuts.',
]
const example = 'Fly a rocket through space and collect five stars!'
const placeholder = field.placeholder
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let timer: number
let score = 0

function react(mood: string, line: string) {
    companion.dataset.mood = mood
    speech.textContent = line
}

function phase(name: string, message: string) {
    clearTimeout(timer)
    stage.dataset.phase = name
    status.textContent = message
    launch.hidden = name !== 'ready' && name !== 'paused'
    star.hidden = name !== 'playing'
}

function ready() {
    react('happy', 'Ready for takeoff! Can you get all five stars?')
    launch.textContent = 'Play demo'
    phase('ready', 'Star Dash')
}

function build(prompt: string) {
    const text = prompt.toLowerCase()
    stage.dataset.world = /sunset|lava|fire|desert|sunrise/.test(text) ? 'sunset'
        : /\bice\b|snow|winter|frost/.test(text) ? 'ice'
        : /tropical|island|jungle/.test(text) ? 'island' : 'space'
    ship.removeAttribute('style')
    if (reduced.matches) return ready()
    react('working', 'Let me build that world…')
    phase('sky', 'Painting the sky...')
    timer = window.setTimeout(() => {
        phase('terrain', 'Building the mountains...')
        timer = window.setTimeout(() => {
            phase('rocket', 'Launching your rocket...')
            timer = window.setTimeout(ready, 850)
        }, 750)
    }, 650)
}

// The example is a placeholder so it never overwrites a draft.
const observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) return
    observer.disconnect()
    if (reduced.matches) {
        field.placeholder = example
        ready()
        return
    }
    phase('typing', 'Star Dash')
    let length = 0
    function type() {
        field.placeholder = example.slice(0, ++length)
        timer = window.setTimeout(length < example.length ? type : () => build(example), length < example.length ? 45 : 450)
    }
    type()
}, { threshold: .35 })
observer.observe(creator)

function edit() {
    const text = field.value.trim()
    react('curious', !text ? greeting : text.length < 25 ? 'Go on! What’s the goal?' : 'Let’s see that world in Star Dash!')
    observer.disconnect()
    field.placeholder = placeholder
    phase('editing', 'Star Dash')
    ship.removeAttribute('style')
}
field.addEventListener('input', edit)
for (const button of creator.querySelectorAll<HTMLElement>('[data-idea]')) {
    button.addEventListener('click', () => {
        const options = surprises.filter(prompt => prompt !== field.value)
        field.value = prompts[button.dataset.idea ?? ''] ?? options[Math.floor(Math.random() * options.length)]
        field.dispatchEvent(new Event('input', { bubbles: true }))
        field.focus({ preventScroll: true })
        field.setSelectionRange(field.value.length, field.value.length)
    })
}
field.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault()
        form.requestSubmit()
    }
})
form.addEventListener('submit', event => {
    event.preventDefault()
    observer.disconnect()
    const prompt = field.value.trim()
    if (!prompt) field.placeholder = example
    build(prompt || example)
})

function position(element: HTMLElement, x: number, y: number) {
    element.style.left = x + '%'
    element.style.top = y + '%'
}

function target() {
    const x = (score % 2 ? 11 : 62) + Math.random() * 27
    const y = 33 + Math.random() * 51
    position(star, x, y)
    phase('playing', 'Tap the star!  ' + score + ' / 5')
}

function pauseDemo() {
    if (stage.dataset.phase !== 'playing') return
    phase('paused', 'Paused')
    launch.textContent = 'Resume'
}
subscribeNavigation(pauseDemo)
window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.repeat) pauseDemo()
})
new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) pauseDemo()
}).observe(stage)
launch.addEventListener('click', () => {
    if (stage.dataset.phase === 'paused') {
        phase('playing', 'Tap the star!  ' + score + ' / 5')
        star.focus({ preventScroll: true })
        return
    }
    react('curious', 'Follow the stars!')
    score = 0
    ship.removeAttribute('style')
    target()
    star.focus({ preventScroll: true })
})
star.addEventListener('click', () => {
    position(ship, parseFloat(star.style.left), parseFloat(star.style.top))
    score++
    if (score < 5) return target()
    react('happy', 'Five out of five! High five!')
    phase('ready', 'All 5 stars collected!')
    launch.textContent = 'Play again'
    launch.focus({ preventScroll: true })
})

const journey = document.querySelector<HTMLElement>('.journey')!
const lobby = journey.querySelector<HTMLElement>('.lobby')!
const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add(entry.target === lobby ? 'inviting' : 'show-steps')
        reveal.unobserve(entry.target)
    }
}, { threshold: .22 })
reveal.observe(journey)
reveal.observe(lobby)
lobby.querySelector('button')!.onclick = () => {
    for (const animation of lobby.getAnimations({ subtree: true })) {
        animation.currentTime = 0
        animation.play()
    }
}
