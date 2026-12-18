import { sound } from './sound.js'

const strip = document.querySelector('.world-strip')
const [prev, next] = document.querySelectorAll('.world-controls button')
function updateArrows() {
    prev.disabled = strip.scrollLeft < 2
    next.disabled = strip.scrollLeft >= strip.scrollWidth - strip.clientWidth - 2
}
let current = 0
function stride() {
    return strip.children[1].offsetLeft - strip.children[0].offsetLeft
}
function step(direction) {
    const position = strip.scrollLeft / stride()
    const index = direction > 0 ? Math.floor(position + .01) + 1 : Math.ceil(position - .01) - 1
    strip.scrollTo({ left: index * stride() })
    sound('tap')
}
prev.onclick = () => step(-1)
next.onclick = () => step(1)
strip.addEventListener('keydown', event => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    step(event.key === 'ArrowLeft' ? -1 : 1)
})
strip.addEventListener('scroll', () => {
    if (strip.clientWidth) current = Math.round(strip.scrollLeft / stride())
    updateArrows()
}, { passive: true })
new ResizeObserver(() => {
    if (!strip.clientWidth) return
    strip.scrollTo({ left: current * stride(), behavior: 'instant' })
    updateArrows()
}).observe(strip)

function switchViews(group, views) {
    const controls = document.querySelectorAll(group + ' button')
    controls.forEach((button, index) => {
        button.onclick = () => {
            controls.forEach((control, i) => {
                control.setAttribute('aria-pressed', String(index === i))
                views[i].hidden = index !== i
            })
            sound('tap')
        }
    })
}
switchViews('.studio-controls', document.querySelectorAll('.studio-view'))
switchViews('.build-stages [role=group]', document.querySelectorAll('.build-stages img'))

const viewer = document.querySelector('.viewer')
const enlarged = viewer.querySelector('img')
for (const button of document.querySelectorAll('.zoom')) {
    button.onclick = () => {
        const image = button.querySelector('img:not([hidden])')
        enlarged.src = image.src
        enlarged.alt = image.alt
        viewer.showModal()
    }
}
viewer.querySelector('button').onclick = () => viewer.close()
viewer.onclick = event => {
    if (event.target === viewer) viewer.close()
}
