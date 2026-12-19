import type { ReactNode } from 'react'
import { Search, Gamepad2, MountainSnow, Orbit, TreePine, Waves, Flag, Palmtree, Zap } from 'lucide-react'

const counts = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
export const number = (value: number) => counts.format(value)
export const dateTime = (at: number) =>
    new Date(at).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
    })
export const time = (at: number) => new Date(at).toLocaleTimeString('en-GB')

export function Badge({
    children,
    tone = 'gray',
}: {
    children: ReactNode
    tone?: 'green' | 'amber' | 'red' | 'blue' | 'gray'
}) {
    return <span className={'badge ' + tone}>{children}</span>
}

const covers: Record<string, [typeof Gamepad2, string, string]> = {
    apex: [Flag, '#ff9261', '#bb2346'],
    riptide: [Waves, '#1ccad2', '#1d44bc'],
    castaway: [Palmtree, '#f2be41', '#cc5728'],
    neon: [Zap, '#ff64c8', '#602fdb'],
    orbit: [Orbit, '#9285ff', '#35329d'],
    hollow: [TreePine, '#47cc96', '#186752'],
    summit: [MountainSnow, '#46bfd9', '#1d4591'],
}

export function GameIcon({ id }: { id: string }) {
    const [Symbol, a, b] = Object.hasOwn(covers, id) ? covers[id] : ([Gamepad2, '#7697af', '#314768'] as const)
    return (
        <span className="game-icon" style={{ background: 'linear-gradient(145deg,' + a + ',' + b + ')' }}>
            <Symbol size={20} aria-hidden="true" />
        </span>
    )
}

export function Avatar({ name }: { name: string }) {
    const words = name.split(' ')
    const initials = words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)
    return (
        <span className="avatar" aria-hidden="true">
            {initials.toUpperCase()}
        </span>
    )
}

export function TextSearch({
    label,
    value,
    placeholder,
    set,
}: {
    label: string
    value: string
    placeholder: string
    set: (value: string) => void
}) {
    return (
        <div className="text-search">
            <Search size={16} />
            <input
                type="search"
                aria-label={label}
                placeholder={placeholder}
                value={value}
                onChange={(event) => set(event.target.value)}
            />
        </div>
    )
}
