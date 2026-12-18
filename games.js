const find = (selector) => document.querySelector(selector)
const cards = [...document.querySelectorAll('article')]
const search = find('.search input')
const hearts = document.querySelectorAll('.heart')
const favorites = new Set()
export function setFavorites(ids) {
    favorites.clear()
    ids.forEach((id) => favorites.add(id))
    render()
}

function render() {
    const query = search.value.trim().toLowerCase()
    const liked = location.hash === '#favoriten'
    const browse = liked || location.hash === '#games' || !!query
    document.body.classList.toggle('browsing', browse)
    find('#heading').textContent = query
        ? 'Suchergebnisse'
        : liked
          ? 'Favoriten'
          : browse
            ? 'Alle Spiele'
            : 'Unsere Spiele'
    for (const link of document.querySelectorAll('nav a')) {
        if (link.hash === (query ? '#games' : location.hash || '#start'))
            link.setAttribute('aria-current', 'page')
        else link.removeAttribute('aria-current')
    }
    for (const button of hearts) button.setAttribute('aria-pressed', favorites.has(button.dataset.fav))
    for (const game of cards) {
        game.hidden = query
            ? !game.textContent.toLowerCase().includes(query)
            : liked && !favorites.has(game.id)
    }
    find('#empty').hidden = cards.some((game) => !game.hidden)
    find('#empty p').textContent = query
        ? 'Kein Spiel gefunden.'
        : 'Tippe auf das Herz, um ein Spiel hier zu speichern.'
    find('.note').hidden = !find('#empty').hidden
}

function navigate() {
    search.value = ''
    render()
    window.scrollTo(0, 0)
}
window.addEventListener('hashchange', navigate)
for (const link of document.querySelectorAll('a[href^="#"]')) {
    link.onclick = () => {
        if (location.hash === link.hash) navigate()
    }
}
search.oninput = () => {
    render()
    window.scrollTo(0, 0)
}
search.onkeydown = (event) => {
    if (event.key === 'Escape' && !search.value) search.blur()
}
window.addEventListener('keydown', (event) => {
    if (
        event.key === '/' &&
        !document.querySelector('dialog[open]') &&
        document.activeElement !== search &&
        !event.ctrlKey &&
        !event.metaKey
    ) {
        event.preventDefault()
        search.focus()
    }
})
render()
const strip = find('.strip')
const group = strip.firstElementChild
for (let i = 0; i < 3; i++) strip.append(group.cloneNode(true))

const mascot = find('.mascot')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const stage = find('.stage')
stage.onpointermove = (event) => {
    if (reduced.matches || event.pointerType !== 'mouse') return
    const box = stage.getBoundingClientRect()
    const x = (event.clientX - box.left) / box.width - .5
    const y = (event.clientY - box.top) / box.height - .5
    mascot.style.translate = (x * 28) + 'px ' + (y * 22) + 'px'
}
stage.onpointerleave = () => mascot.style.translate = ''
mascot.onclick = () => {
    if (reduced.matches) {
        mascot.animate([{ filter: 'brightness(1.25)' }, { filter: 'none' }], 200)
        return
    }
    mascot.animate([
        { transform: 'none' },
        { transform: 'translateY(4%) scale(1.04,.94)', offset: .16 },
        { transform: 'translateY(-10%) rotate(-10deg) scale(1.08)', offset: .5 },
        { transform: 'none' }
    ], { duration: 590, easing: 'ease-in-out' })
    for (const star of document.querySelectorAll('.spark')) {
        star.animate([{ transform: 'none' }, { transform: 'scale(1.7) rotate(90deg)' }, { transform: 'none' }], 580)
    }
}
