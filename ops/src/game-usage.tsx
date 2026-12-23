import type { Game, Generation } from '../contracts.ts'
import { number } from './ui.tsx'

export function GameUsage({ runs, games, hours }: { runs: Generation[]; games: Game[]; hours?: number }) {
    const names = new Map(games.map((game) => [game.id, game.name]))
    const groups = Map.groupBy(runs, (run) => run.gameId)
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Generation usage by game</h2>
                <small>Includes failed and cancelled runs</small>
            </div>
            <div className="table-wrap">
                <table aria-label="Generation usage by game">
                    <caption>
                        Time and input + output tokens are averaged per run. Each run counts as one iteration in its
                        session during the selected period.
                    </caption>
                    <thead>
                        <tr>
                            <th>Game</th>
                            <th>Runs</th>
                            <th>Avg. generation time</th>
                            <th>Avg. AI tokens</th>
                            <th>Success rate</th>
                            <th>Avg. iterations per session</th>
                        </tr>
                    </thead>
                    <tbody>
                        {Array.from(groups, ([id, attempts]) => {
                            const count = attempts.length
                            const sessions = new Set(
                                attempts.map((run) => JSON.stringify([run.playerId, run.sessionId])),
                            )
                            const successes = attempts.filter((run) => run.status === 'success').length
                            const duration = attempts.reduce((sum, run) => sum + run.durationMs, 0)
                            const tokens = attempts.reduce(
                                (sum, run) =>
                                    run.operations.reduce((total, op) => total + op.inputTokens + op.outputTokens, sum),
                                0,
                            )
                            const href =
                                '#history/' + encodeURIComponent(id) + '?group=Game' + (hours ? '&hours=' + hours : '')
                            return (
                                <tr key={id}>
                                    <td>
                                        <a href={href}>{names.get(id) ?? id}</a>
                                    </td>
                                    <td>{number(count)}</td>
                                    <td>{number(duration / count)} ms</td>
                                    <td>{number(tokens / count)}</td>
                                    <td>{number((100 * successes) / count)}%</td>
                                    <td>{number(count / sessions.size)}</td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    )
}
