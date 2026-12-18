const creator = document.querySelector('.creator')
const form = creator.querySelector('form')
const field = form.querySelector('textarea')
const stage = creator.querySelector('.star-dash')
const status = stage.querySelector('.dash-status')
const launch = stage.querySelector('.launch')
const star = stage.querySelector('.collect')
const ship = stage.querySelector('.ship')
const example = 'Fly a rocket through space and collect five stars!'
const placeholder = field.placeholder
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let timer
let score = 0

function phase(name, message) {
    clearTimeout(timer)
    stage.dataset.phase = name
    status.textContent = message
    launch.hidden = name !== 'ready'
    star.hidden = name !== 'playing'
}

function ready() {
    launch.textContent = 'Play demo'
    phase('ready', 'Star Dash')
}

function build(prompt) {
    const text = prompt.toLowerCase()
    stage.dataset.world = /sunset|lava|fire|desert|sunrise/.test(text) ? 'sunset'
        : /\bice\b|snow|winter|frost/.test(text) ? 'ice' : 'space'
    ship.removeAttribute('style')
    if (reduced.matches) return ready()
    phase('sky', 'Painting the sky...')
    timer = setTimeout(() => {
        phase('terrain', 'Building the mountains...')
        timer = setTimeout(() => {
            phase('rocket', 'Launching your rocket...')
            timer = setTimeout(ready, 850)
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
        timer = setTimeout(length < example.length ? type : () => build(example), length < example.length ? 45 : 450)
    }
    type()
}, { threshold: .35 })
observer.observe(creator)

function edit() {
    observer.disconnect()
    field.placeholder = placeholder
    phase('editing', 'Star Dash')
    ship.removeAttribute('style')
}
field.addEventListener('input', edit)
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

function position(element, x, y) {
    element.style.left = x + '%'
    element.style.top = y + '%'
}

function target() {
    const x = (score % 2 ? 11 : 62) + Math.random() * 27
    const y = 33 + Math.random() * 51
    position(star, x, y)
    phase('playing', 'Tap the star!  ' + score + ' / 5')
}

launch.addEventListener('click', () => {
    score = 0
    ship.removeAttribute('style')
    target()
    star.focus({ preventScroll: true })
})
star.addEventListener('click', () => {
    position(ship, parseFloat(star.style.left), parseFloat(star.style.top))
    score++
    if (score < 5) return target()
    phase('ready', 'All 5 stars collected!')
    launch.textContent = 'Play again'
    launch.focus({ preventScroll: true })
})
