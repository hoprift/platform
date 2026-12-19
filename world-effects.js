import './world-effects.css'

const strip = document.querySelector('.world-strip')
const cards = [...strip.querySelectorAll('figure')]
const scenery = document.createElement('div')
const panorama = document.createElement('div')
scenery.append(panorama)
scenery.className = 'world-scenery'
scenery.setAttribute('aria-hidden', 'true')
strip.parentElement.prepend(scenery)

const skies = {
    Rio: '#ffbe94',
    Nordkai: '#98dfff',
    Savanna: '#ffda70',
    Frostwerk: '#bdbaff',
    Leipzig: '#abf2bf',
    Sirocco: '#ffacac',
}

// Reuse the carousel's lazy-loaded artwork, including Vite's production URLs.
const locations = cards.map((card, index) => {
    const name = card.querySelector('h3').textContent
    const image = card.querySelector('img')
    const scene = document.createElement('div')
    scene.style.backgroundColor = skies[name] || 'var(--mint)'
    function paint() {
        scene.style.backgroundImage = `url("${image.currentSrc}")`
    }
    if (image.complete) paint()
    else image.addEventListener('load', paint, { once: true })
    panorama.append(scene)

    // On wide screens several locations share the last scroll position.
    // Let the player pick any of them without moving the strip.
    const pin = document.createElement('button')
    pin.type = 'button'
    pin.className = 'world-pin'
    pin.setAttribute('aria-label', `Set ${name} as backdrop`)
    pin.title = pin.getAttribute('aria-label')
    pin.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/>
        <circle cx="12" cy="10" r="3"/>
    </svg>`
    pin.onclick = () => select(index)
    card.append(pin)
    return { pin, scene }
})

let active
function select(index) {
    if (index === active) return
    active = index
    locations.forEach(({ pin, scene }, i) => {
        pin.setAttribute('aria-pressed', String(i === index))
        scene.classList.toggle('current', i === index)
    })
}

function followStrip() {
    const step = cards[1].offsetLeft - cards[0].offsetLeft
    if (!step) return
    const end = strip.scrollWidth - strip.clientWidth
    const left = Math.max(0, strip.scrollLeft)
    select(left >= end - 2 ? cards.length - 1 : Math.round(left / step))
}

select(0)
strip.addEventListener('scroll', followStrip, { passive: true })
