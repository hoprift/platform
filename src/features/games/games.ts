import { subscribeNavigation } from '../../app/navigation.ts'
import { resetRound } from './arcade.ts'
import { sound } from '../../lib/sound.ts'
import './previews.ts'
import '../home/stories.ts'
import './creator.ts'
import '../home/companion.ts'
import '../home/card-depth.ts'
import '../../styles/motion.css'

const find = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const search = find<HTMLInputElement>('.search input')
subscribeNavigation(resetRound)
window.addEventListener('keydown', event => {
    if (event.key === '/' && !document.querySelector('dialog[open]') &&
        event.target instanceof Element && !event.target.matches('input, textarea, [contenteditable]') && !event.ctrlKey && !event.metaKey) {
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
const strip = find('.strip')
const group = strip.firstElementChild!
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
let reset: number
let clearReply: number
let move: Animation | undefined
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
    clearReply = window.setTimeout(() => reply.textContent = '', 1500)
    reset = window.setTimeout(() => hops = 0, 2400)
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
        mascot.parentElement!.append(bit)
        const burst = bit.animate([
            { transform: 'scale(0)' },
            { opacity: 1, offset: .62 },
            { transform: `translate(${Math.cos(angle)*radius}px,${Math.sin(angle)*radius}px) rotate(420deg)`, opacity: 0 }
        ], { duration: 700 + Math.random() * 270, easing: 'ease-out' })
        burst.onfinish = () => bit.remove()
    }
    for (const star of document.querySelectorAll<HTMLElement>('.spark')) {
        star.animate([{ transform: 'none' }, { transform: 'scale(1.7) rotate(90deg)' }, { transform: 'none' }], 580)
    }
}
