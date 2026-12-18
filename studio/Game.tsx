import { useEffect, useRef, useState } from 'react'
import type { GameConfig } from './model'

const palettes = {
    Sunset: ['#ff9bb5', '#ffe184', '#fa8070', '#994c86'],
    Ocean: ['#689aff', '#83f8ef', '#368fce', '#1d538d'],
    Forest: ['#7addbd', '#f4ffa2', '#4ab883', '#22685d'],
}
const ink = '#161519'
const duration = 30
const floor = 276

export function Game({game, onStart, onFinish}: {game: GameConfig, onStart: () => void, onFinish: (score: number) => void}) {
    return <Round key={JSON.stringify([game.mode, game.theme, game.difficulty, game.title])}
        game={game} onStart={onStart} onFinish={onFinish} />
}

function Round({game, onStart, onFinish}: {game: GameConfig, onStart: () => void, onFinish: (score: number) => void}) {
    const canvas = useRef<HTMLCanvasElement>(null)
    const finish = useRef(onFinish)
    useEffect(() => { finish.current = onFinish }, [onFinish])
    const [phase, setPhase] = useState<'ready' | 'playing' | 'done'>('ready')
    const [result, setResult] = useState(0)
    const collect = game.mode === 'collect'
    const goal = collect ? 'Catch the stars' : 'Dodge the spikes'

    useEffect(() => {
        if (phase === 'done') return
        const surface = canvas.current!
        const ctx = surface.getContext('2d')!
        ctx.setTransform(2, 0, 0, 2, 0, 0)
        ctx.lineJoin = ctx.lineCap = 'round'
        const [sky, light, far, near] = palettes[game.theme]
        const gradient = ctx.createLinearGradient(0, 0, 0, 310)
        gradient.addColorStop(0, sky)
        gradient.addColorStop(1, light)
        const speed = { Easy: 148, Normal: 202, Hard: 264 }[game.difficulty]
        let elapsed = 0, previous = 0, frame = 0, next = 0, score = 0
        let x = 320, target = x, direction = 0
        const items: { x:number, y:number }[] = []
        const sparks: { x:number, y:number, dx:number, dy:number, life:number }[] = []

        function move(e: PointerEvent) {
            const rect = surface.getBoundingClientRect()
            direction = 0
            target = (e.clientX - rect.left) / rect.width * 640
        }
        function steer(e: KeyboardEvent) {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
            e.preventDefault()
            const sign = e.key === 'ArrowLeft' ? -1 : 1
            if (e.type === 'keydown') direction = sign
            else if (direction === sign) direction = 0
        }
        function stop() { direction = 0 }
        function shape(color: string, width = 0) {
            ctx.fillStyle = color
            ctx.fill()
            if (width) {
                ctx.strokeStyle = ink
                ctx.lineWidth = width
                ctx.stroke()
            }
        }
        function oval(cx:number, cy:number, rx:number, ry:number, color:string, outline = 0) {
            ctx.beginPath()
            ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
            shape(color, outline)
        }
        function draw(time: number) {
            const dt = previous ? Math.min((time - previous) / 1000, .05) : 0
            previous = time
            elapsed += dt
            if (direction) target = x + direction * dt * 435
            x = Math.max(26, Math.min(614, x + Math.max(-dt * 750, Math.min(dt * 750, target - x))))
            if (elapsed >= next && phase === 'playing') {
                items.push({ x: 25 + Math.random() * 590, y: -16 })
                next = elapsed + (collect ? 130 : 102) / speed
            }
            ctx.fillStyle = gradient
            ctx.fillRect(0, 0, 640, 340)
            oval(492, 99, 55, 55, '#fffac4')
            for (let i = 0; i < 4; i++) {
                const cx = 700 - (i * 193 + elapsed * 14) % 772
                const cy = 67 + i * 19
                oval(cx, cy, 51, 10, '#fff9')
                oval(cx + 10, cy - 9, 21, 12, '#fff9')
            }
            for (let i = 0; i < 2; i++) {
                for (let j = 0; j < 7; j++) {
                    const cx = j * 128 - (elapsed * (i + 1) * 22) % 128
                    oval(cx, 345, 126, 118 + 48 * (1 - i) + Math.cos(j * Math.PI + i) * 27, i ? near : far)
                }
            }

            for (let i = items.length - 1; i >= 0; i--) {
                const item = items[i]
                item.y += speed * dt
                const hit = Math.hypot(x - item.x, floor - item.y) < 33
                if (hit || item.y > 360) {
                    items.splice(i, 1)
                    if (hit) {
                        score += collect ? 1 : -2
                        for (let j = 0; j < 12; j++) {
                            sparks.push({ x:item.x, y:item.y, dx:Math.cos(j)*133, dy:Math.sin(j)*133, life:.35 })
                        }
                    } else if (!collect) score++
                    continue
                }
                ctx.save()
                ctx.translate(item.x, item.y)
                ctx.rotate(elapsed * (collect ? 1.6 : -2.5))
                ctx.beginPath()
                const n = collect ? 5 : 8
                for (let j = 0; j < 2 * n; j++) {
                    const r = j % 2 ? 10 : 19
                    const angle = j * Math.PI / n
                    ctx.lineTo(Math.sin(angle) * r, Math.cos(angle) * r)
                }
                ctx.closePath()
                shape(collect ? '#ffdc39' : '#ff516d', 3)
                oval(-3,-4,3,3,'white')
                ctx.restore()
            }
            score = Math.max(0, score)
            for (let i = sparks.length - 1; i >= 0; i--) {
                const s = sparks[i]
                s.life -= dt
                if (s.life <= 0) { sparks.splice(i, 1); continue }
                s.x += s.dx * dt
                s.y += s.dy * dt
                oval(s.x, s.y, 10*s.life, 10*s.life, collect ? '#ffdc39' : '#ff516d')
            }
            ctx.save()
            ctx.translate(x, floor + Math.sin(elapsed * 6) * 2)
            ctx.rotate(direction * .13)
            oval(0, 23, 27, 5, '#fff9')
            oval(0, 16, 29, 6, '#a885ff', 3)
            ctx.beginPath()
            ctx.moveTo(-16,-9)
            ctx.bezierCurveTo(-26,-32,-9,-38,-4,-14)
            ctx.lineTo(4,-14)
            ctx.bezierCurveTo(9,-38,26,-32,16,-9)
            ctx.bezierCurveTo(34,22,-34,22,-16,-9)
            shape(ink, 3)
            for (const eye of [-7,7]) oval(eye,0,2.4,4,'#ffdc39')
            ctx.restore()
            ctx.font = 'bold 23px system-ui'
            ctx.fillStyle = ink
            ctx.textAlign = 'left'
            ctx.fillText('Score  ' + score, 19, 36)
            ctx.textAlign = 'right'
            ctx.fillText(Math.ceil(duration - elapsed) + 's', 622, 36)
            if (elapsed >= duration) {
                setResult(score)
                setPhase('done')
                finish.current(score)
            } else if (phase === 'playing') frame = requestAnimationFrame(draw)
        }
        draw(0)
        if (phase !== 'playing') return
        surface.focus({preventScroll:true})
        surface.addEventListener('keydown', steer)
        surface.addEventListener('keyup', steer)
        surface.addEventListener('blur', stop)
        surface.addEventListener('pointermove', move)
        surface.addEventListener('pointerdown', move)
        return () => {
            cancelAnimationFrame(frame)
            surface.removeEventListener('keydown', steer)
            surface.removeEventListener('keyup', steer)
            surface.removeEventListener('blur', stop)
            surface.removeEventListener('pointermove', move)
            surface.removeEventListener('pointerdown', move)
        }
    }, [phase, collect, game.theme, game.difficulty])

    return <div style={{width:'100%', color:ink}}>
        <div style={{position:'relative', borderRadius:18, overflow:'hidden', border:'2px solid'}}>
            <canvas ref={canvas} width={1280} height={680} tabIndex={phase === 'playing' ? 0 : -1}
                aria-label={game.title + '. ' + goal + '. Use left and right arrows or drag to move.'}
                style={{width:'100%', display:'block', touchAction:phase === 'playing' ? 'none' : 'auto', outlineOffset:-5}} />
            {phase !== 'playing' && <div style={{position:'absolute', inset:0, display:'grid', placeContent:'center', justifyItems:'center', gap:10, background:'#fffaf02b'}}>
                <strong aria-live="polite" style={{fontSize:'clamp(16px,2vw,24px)'}}>
                    {phase === 'done' ? 'Final score · ' + result : goal}
                </strong>
                <button type="button" onClick={() => { onStart(); setPhase('playing') }}
                    style={{background:'#ffdc39', color:ink, border:'2px solid', borderRadius:24, padding:'8px 20px', fontWeight:900, boxShadow:'2px 3px', cursor:'pointer'}}>
                    {phase === 'ready' ? 'Play' : 'Play again'}
                </button>
            </div>}
        </div>
        <p style={{fontSize:14, textAlign:'center', margin:'10px 0'}}>{goal} · {collect ? '+1 per catch' : '+1 per dodge, −2 per hit'} · Drag or use ← →</p>
    </div>
}
