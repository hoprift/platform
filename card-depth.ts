import './card-depth.css'

const motion = matchMedia('(any-hover: hover) and (prefers-reduced-motion: no-preference)')

for (const card of document.querySelectorAll<HTMLElement>('.catalog .cards article')) {
    let frame: number | undefined
    let pointer: PointerEvent | undefined

    function update() {
        frame = undefined
        // Measure the stationary article so the tilt can't feed back into pointer coordinates.
        const bounds = card.getBoundingClientRect()
        if (!bounds.width || !bounds.height) return
        if (!pointer) return
        const axis = (value: number) => Math.max(-1, Math.min(1, value * 2 - 1)).toFixed(3)
        card.style.setProperty('--tilt-x', axis((pointer.clientX - bounds.left) / bounds.width))
        card.style.setProperty('--tilt-y', axis((pointer.clientY - bounds.top) / bounds.height))
        card.classList.add('tilting')
    }

    function track(event: PointerEvent) {
        if (event.pointerType === 'touch' || !motion.matches) return
        pointer = event
        frame ??= requestAnimationFrame(update)
    }

    function reset() {
        if (frame !== undefined) cancelAnimationFrame(frame)
        frame = pointer = undefined
        card.classList.remove('tilting')
        card.style.removeProperty('--tilt-x')
        card.style.removeProperty('--tilt-y')
    }

    card.addEventListener('pointerenter', track)
    card.addEventListener('pointermove', track)
    card.addEventListener('pointerleave', reset)
    card.addEventListener('pointercancel', reset)
    motion.addEventListener('change', reset)
    window.addEventListener('blur', reset)
}
