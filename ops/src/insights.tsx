import { useState } from 'react'
import type { Snapshot } from '../contracts.ts'
import { Opportunities } from './opportunities.tsx'
import { GameUsage } from './game-usage.tsx'
import { Comparison } from './comparison.tsx'
import { Failures } from './failures.tsx'
import { Operations } from './operations.tsx'
import { Repeats } from './repeats.tsx'
import { number } from './ui.tsx'

export function Insights({ data }: { data: Snapshot }) {
    const [range, setRange] = useState(720)
    const [game, setGame] = useState('')
    const active = data.generations.filter((run) => run.at <= data.now && data.now - run.at <= range * 3_600_000)
    const runs = active.filter((run) => !game || run.gameId === game)
    const successes = runs.filter((run) => run.status === 'success').length
    const sessions = new Set(runs.map((run) => JSON.stringify([run.gameId, run.playerId, run.sessionId]))).size
    const games = new Map(data.games.map((g) => [g.id, g.name]))
    return (
        <>
            <div className="toolbar">
                <select
                    aria-label="Insights period"
                    value={range}
                    onChange={(event) => setRange(Number(event.target.value))}
                >
                    <option value="24">Last 24 hours</option>
                    <option value="168">Last 7 days</option>
                    <option value="720">Last 30 days</option>
                </select>
                <select aria-label="Game" value={game} onChange={(event) => setGame(event.target.value)}>
                    <option value="">All games</option>
                    {[...new Set([...data.generations.map((run) => run.gameId), ...(game ? [game] : [])])].map((id) => (
                        <option key={id} value={id}>
                            {games.get(id) ?? id}
                        </option>
                    ))}
                </select>
                <span className="muted">
                    {number(runs.length)} {runs.length === 1 ? 'generation' : 'generations'}
                </span>
            </div>
            {runs.length ? (
                <>
                    <div className="metrics">
                        <section className="panel padded token-stat">
                            Success rate<strong>{number((100 * successes) / runs.length)}%</strong>
                            {number(successes)} of {number(runs.length)} succeeded
                        </section>
                        <section className="panel padded token-stat">
                            Avg. iterations per session<strong>{number(runs.length / sessions)}</strong>
                            {number(runs.length)} {runs.length === 1 ? 'attempt' : 'attempts'} across {number(sessions)}{' '}
                            {sessions === 1 ? 'session' : 'sessions'}
                        </section>
                    </div>
                    <Opportunities runs={runs} />
                    <Operations runs={runs} />
                    <Failures runs={runs} />
                    <Repeats runs={runs} />
                    <Comparison runs={runs} />
                    <GameUsage runs={runs} games={data.games} hours={range} />
                </>
            ) : (
                <p className="panel empty">No generations in this time range.</p>
            )}
        </>
    )
}
