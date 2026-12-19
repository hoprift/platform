import { sound } from '../../lib/sound.ts'

const machine = document.querySelector<HTMLElement>('.machine')!
const signal = machine.querySelector<HTMLElement>('.signal')!
const controls = machine.querySelector<HTMLElement>('#controls')!
const hint = controls.textContent
const record = document.querySelector<HTMLElement>('.record strong')!
const bestKey = 'hoprift.blitz.best'
let best = Infinity
let timer: number
let startTime: number
let frame = 0
let due: number
let pausedAt: number
let previous: string | undefined
try {
    const saved = Number(localStorage.getItem(bestKey))
    if (saved > 0 && Number.isFinite(saved)) best = saved
} catch { /* Private browsing can block storage. */ }
if (best < Infinity) record.textContent = best + ' ms'

function phase(name: 'idle' | 'paused' | 'waiting' | 'go' | 'early' | 'result', text: string) {
    if (name !== 'idle' && name !== 'paused') sound(name === 'waiting' ? 'tap' : name)
    machine.dataset.phase = name
    signal.textContent = text
    controls.textContent = ['early', 'result'].includes(name) ? 'Play again ↗' : hint
}

export function resetRound() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    phase('idle', 'Start')
}

function waitForGo(delay: number) {
    due = performance.now() + delay
    phase('waiting', 'Wait…')
    timer = window.setTimeout(() => {
        frame = requestAnimationFrame(() => {
            phase('go', 'Go!')
            startTime = performance.now()
        })
    }, delay)
}

function pauseRound() {
    if (!['waiting', 'go'].includes(machine.dataset.phase ?? '')) return
    previous = machine.dataset.phase
    pausedAt = performance.now()
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    phase('paused', 'Paused')
    controls.textContent = 'Tap to resume'
}
window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.repeat) pauseRound()
})
new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) pauseRound()
}).observe(machine)

function playRound() {
    const now = performance.now()
    switch (machine.dataset.phase) {
        case 'paused':
            if (previous === 'waiting') waitForGo(Math.max(0, due - pausedAt))
            else {
                startTime += now - pausedAt
                phase('go', 'Go!')
            }
            break
        case 'waiting':
            clearTimeout(timer)
            cancelAnimationFrame(frame)
            phase('early', 'Too soon!')
            break
        case 'go': {
            const elapsed = Math.max(1, Math.round(now - startTime))
            phase('result', elapsed + ' ms')
            if (elapsed < best) {
                best = elapsed
                record.textContent = best + ' ms'
                try { localStorage.setItem(bestKey, String(best)) } catch { /* Session only */ }
            }
            break
        }
        default:
            waitForGo(1200 + Math.random() * 2300)
    }
}

// Use the initial press for timing. Native clicks without a pointer still support assistive tech.
machine.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    machine.focus({ preventScroll: true })
    playRound()
})
machine.addEventListener('click', event => {
    if (event.detail === 0) playRound()
})
// Space already plays on keydown. Its native button click on release would play a second time.
machine.addEventListener('keyup', event => {
    if (event.key === ' ') event.preventDefault()
})
document.addEventListener('keydown', event => {
    if (event.key !== ' ' && event.key !== 'Enter') return
    if (event.target !== machine) {
        if (event.key !== ' ' || event.target !== document.body) return
        const rect = machine.getBoundingClientRect()
        if (!rect.height || rect.bottom < innerHeight * .3 || rect.top > innerHeight * .7) return
    }
    event.preventDefault()
    if (event.repeat) return
    machine.focus({ preventScroll: true })
    playRound()
})

function cancelActiveRound() {
    if (['waiting', 'go'].includes(machine.dataset.phase ?? '')) resetRound()
}
document.addEventListener('visibilitychange', cancelActiveRound)
machine.addEventListener('blur', cancelActiveRound)
new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) {
        cancelActiveRound()
        machine.blur()
    }
}).observe(machine)

const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
        if (!entry.isIntersecting) continue
        entry.target.classList.add('arrived')
        reveal.unobserve(entry.target)
    }
})
for (const block of document.querySelectorAll(`
    .catalog article, .friends, .challenge .wrap > div, .machine,
    .story .wrap > div, .values, .meet, .faq, .footer-top, .wordmark,
    .world-header, .studio-header, .spread, .footer-art
`)) {
    reveal.observe(block)
}
