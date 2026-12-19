export {}
const hover = matchMedia('(hover:hover) and (prefers-reduced-motion:no-preference)')
const previews = document.querySelectorAll<HTMLElement>('.catalog article')
let current: (() => void) | undefined

for (const card of previews) {
    const video = card.querySelector('video')!
    const button = card.querySelector<HTMLElement>('.preview')!
    let timer: number
    function stop() {
        clearTimeout(timer)
        if (current !== stop) return
        current = undefined
        video.pause()
        card.classList.remove('playing')
        button.setAttribute('aria-pressed', 'false')
        button.textContent = 'Preview'
    }
    function play() {
        current?.()
        current = stop
        video.muted = true
        video.currentTime = 0
        button.textContent = 'Loading…'
        button.setAttribute('aria-pressed', 'true')
        video.play().catch(error => {
            if (error.name === 'AbortError' || current !== stop) return
            stop()
            button.textContent = 'Retry'
        })
    }
    video.onplaying = () => {
        if (current !== stop) return
        card.classList.add('playing')
        button.textContent = 'Stop'
    }
    video.onended = stop
    video.onerror = stop
    card.onpointerenter = event => {
        if (event.pointerType === 'mouse' && hover.matches && !(navigator as Navigator & { connection?: { saveData: boolean } }).connection?.saveData) {
            timer = window.setTimeout(play, 280)
        }
    }
    card.onpointerleave = event => {
        if (event.pointerType === 'mouse') stop()
    }
    button.onclick = () => {
        clearTimeout(timer)
        if (current === stop) stop()
        else play()
    }
    card.addEventListener('keydown', event => { if (event.key === 'Escape') stop() })
    new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) stop()
    }).observe(card)
}
document.addEventListener('visibilitychange', () => { if (document.hidden) current?.() })
