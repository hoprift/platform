const toggle = document.querySelector('.audio-toggle')
let context
let enabled = false
try { enabled = localStorage.getItem('hoprift.sound') === 'on' } catch { /* Session only */ }

function display() {
    toggle.setAttribute('aria-pressed', String(enabled))
    toggle.title = enabled ? 'Mute sound effects' : 'Enable sound effects'
}
display()

const melodies = {
    tap: [440, 660],
    on: [523, 659, 784],
    hop: [392, 659, 880],
    spin: [523, 784, 1047, 1319],
    go: [880],
    result: [659, 784, 988],
    early: [330, 220],
}

export function sound(name) {
    if (!enabled || !window.AudioContext) return
    try {
        context ??= new AudioContext()
        if (context.state === 'suspended') context.resume().catch(() => {})
        const start = context.currentTime
        melodies[name].forEach((frequency, index) => {
            const at = start + index * (name === 'tap' ? .035 : .075)
            const osc = context.createOscillator()
            const gain = context.createGain()
            osc.type = 'triangle'
            osc.frequency.setValueAtTime(frequency, at)
            gain.gain.setValueAtTime(0, at)
            gain.gain.linearRampToValueAtTime(name === 'tap' ? .045 : .095, at + .008)
            gain.gain.exponentialRampToValueAtTime(.0001, at + .16)
            osc.connect(gain).connect(context.destination)
            osc.start(at)
            osc.stop(at + .17)
        })
    } catch { /* Audio may be disabled in an embedded browser. */ }
}

toggle.onclick = () => {
    enabled = !enabled
    display()
    try { localStorage.setItem('hoprift.sound', enabled ? 'on' : 'off') } catch { /* Session only */ }
    if (enabled) sound('on')
    else if (context) {
        context.close().catch(() => {})
        context = undefined
    }
}
document.addEventListener('click', event => {
    if (event.target.closest('nav a,.cta,.question button,.preview,.game-filters button,.play-game,.account-button')) sound('tap')
})
