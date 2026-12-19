import { resetRound } from './arcade.js'
import { sound } from './sound.js'
import './previews.js'
import './stories.js'
import './creator.js'
import './generator.js'
import './companion.js'
import './card-depth.js'
import './world-effects.js'
import './motion.css'

const find = (selector) => document.querySelector(selector)
const cards = [...document.querySelectorAll('.catalog article')]
const filters = document.querySelectorAll('[data-filter]')
const search = find('.search input')
const titles = {
    profile: 'My stats',
    friends: 'Friends',
    settings: 'Settings',
    pricing: 'Pricing',
    technology: 'Technology',
    games: 'All games',
    about: 'About us',
    'how-it-works': 'How it works',
}
const aliases = { 'ueber-uns': 'about', blitztest: 'reflex', studio: 'technology' }
let category = 'all'
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let currentPage

function render() {
    const query = search.value.trim().toLowerCase()
    const hash = location.hash.slice(1)
    const page = query ? 'games' : aliases[hash] || hash
    document.body.classList.toggle('player-view', ['profile', 'friends', 'settings'].includes(page))
    document.body.classList.toggle('pricing', page === 'pricing')
    document.body.classList.toggle('technology', page === 'technology')
    document.body.classList.toggle('about', page === 'about')
    document.body.classList.toggle('browsing', page === 'games')
    document.body.classList.toggle('explaining', page === 'how-it-works')
    document.title = Object.hasOwn(titles, page) ? titles[page] + ' – Hoprift' : 'Hoprift – Create and play AI games'
    const active = Object.hasOwn(titles, page) ? page : 'start'
    currentPage = active
    for (const link of document.querySelectorAll('nav a')) {
        if (link.hash === '#' + active) link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
    }
    for (const button of filters) button.setAttribute('aria-pressed', button.dataset.filter === category)
    for (const game of cards) {
        const matches = game.textContent.toLowerCase().includes(query)
        game.hidden = !matches || (category !== 'all' && game.dataset.category !== category)
    }
    find('#empty').hidden = cards.some(game => !game.hidden)
    find('#empty p').textContent = 'No games match your search.'
    return page
}

for (const button of filters) {
    button.onclick = () => {
        category = button.dataset.filter
        render()
    }
}

function navigate() {
    const previous = currentPage
    resetRound()
    search.value = ''
    category = 'all'
    const page = render()
    if (page === 'create') {
        find('.idea textarea').focus({ preventScroll: true })
        find('.creator').scrollIntoView()
    } else if (page === 'reflex') {
        find('.machine').focus({ preventScroll: true })
        find('.machine').scrollIntoView({ block: 'center' })
    } else if (['worlds', 'faq'].includes(page)) {
        find('.' + page).scrollIntoView()
    } else window.scrollTo(0, 0)
    if (previous && previous !== currentPage && !reduced.matches) {
        find('.rift-jump')?.remove()
        const portal = document.createElement('div')
        portal.className = 'rift-jump'
        portal.setAttribute('aria-hidden', 'true')
        portal.append(find('.mascot img').cloneNode())
        document.body.append(portal)
        setTimeout(() => portal.remove(), 550)
    }
}
window.addEventListener('hashchange', navigate)
window.addEventListener('open-profile', navigate)
for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.onclick = event => {
        if (location.hash === link.hash && !event.ctrlKey && !event.metaKey) {
            event.preventDefault()
            navigate()
        }
    }
}
search.oninput = () => {
    category = 'all'
    render()
    window.scrollTo(0, 0)
}
search.onkeydown = event => {
    if (event.key === 'Escape' && !search.value) search.blur()
}
window.addEventListener('keydown', event => {
    if (event.key === '/' && !document.querySelector('dialog[open]') &&
        !event.target.matches('input, textarea, [contenteditable]') && !event.ctrlKey && !event.metaKey) {
        event.preventDefault()
        search.focus()
    }
})
const header = find('header')
function updateHeader() {
    header.classList.toggle('scrolled', window.scrollY > 8)
}
window.addEventListener('scroll', updateHeader, { passive: true })
updateHeader()
find('.top').onclick = () => window.scrollTo({ top: 0, behavior: reduced.matches ? 'instant' : 'smooth' })
for (const button of document.querySelectorAll('.question button')) {
    button.onclick = () => {
        const open = button.getAttribute('aria-expanded') === 'true'
        button.setAttribute('aria-expanded', String(!open))
        button.nextElementSibling.inert = open
    }
}
if (location.hash) navigate()
else render()

const strip = find('.strip')
const group = strip.firstElementChild
for (let i = 0; i < 3; i++) strip.append(group.cloneNode(true))

const mascot = find('.mascot')
const stage = find('.stage')
stage.onpointermove = (event) => {
    if (reduced.matches || event.pointerType !== 'mouse') return
    const box = stage.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width - .5
    const y = (event.clientY - box.top) / box.height - .5
    mascot.style.translate = (x * 28) + 'px ' + (y * 22) + 'px'
    stage.style.setProperty('--drift-x', x * 42 + 'px')
    stage.style.setProperty('--drift-y', y * 32 + 'px')
}
stage.onpointerleave = () => {
    mascot.style.translate = ''
    stage.style.removeProperty('--drift-x')
    stage.style.removeProperty('--drift-y')
}
const reply = find('.hop-reply')
let hops = 0
let reset
let clearReply
let move
mascot.onpointerenter = event => {
    if (event.pointerType === 'mouse' && !reduced.matches) {
        find('.eye.right').animate([{opacity:0}, {opacity:1, offset:.2}, {opacity:1, offset:.75}, {opacity:0}], 410)
    }
}
mascot.onclick = () => {
    clearTimeout(reset)
    clearTimeout(clearReply)
    hops = hops % 3 + 1
    const spin = hops === 3
    sound(spin ? 'spin' : 'hop')
    reply.textContent = ['Boing!', 'Double hop!', 'Combo ×3!'][hops - 1]
    clearReply = setTimeout(() => reply.textContent = '', 1500)
    reset = setTimeout(() => hops = 0, 2400)
    if (reduced.matches) {
        return
    }
    reply.animate([{ scale: .4, rotate: '-18deg' }, { scale: 1.15 }, { scale: 1 }], 300)
    move?.cancel()
    move = mascot.animate([
        { transform: 'none' },
        { transform: 'translateY(4%) scale(1.04,.94)', offset: .16 },
        { transform: spin ? 'translateY(-6%) rotate(180deg) scale(.8)' :
            hops === 2 ? 'translateY(-9%) rotate(14deg)' : 'translateY(-7%) rotate(-10deg)', offset: .5 },
        { transform: spin ? 'translateY(0) rotate(360deg) scale(1)' : 'none' }
    ], { duration: spin ? 780 : 530, easing: 'ease-in-out' })
    for (let i = 0; i < 16; i++) {
        const bit = document.createElement('i')
        bit.className = 'confetti'
        const angle = Math.PI * i / 8
        const radius = mascot.clientWidth * (.47 + Math.random() * .18)
        mascot.parentElement.append(bit)
        const burst = bit.animate([
            { transform: 'scale(0)' },
            { opacity: 1, offset: .62 },
            { transform: `translate(${Math.cos(angle)*radius}px,${Math.sin(angle)*radius}px) rotate(420deg)`, opacity: 0 }
        ], { duration: 700 + Math.random() * 270, easing: 'ease-out' })
        burst.onfinish = () => bit.remove()
    }
    for (const star of document.querySelectorAll('.spark')) {
        star.animate([{ transform: 'none' }, { transform: 'scale(1.7) rotate(90deg)' }, { transform: 'none' }], 580)
    }
}
