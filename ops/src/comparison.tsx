import type { Generation } from '../contracts.ts'
import { number } from './ui.tsx'

function compare(runs: Generation[]) {
    const groups = Map.groupBy(runs, (run) => JSON.stringify([run.model, run.release]))
    return Array.from(groups, ([id, attempts]) => {
        const { model, release } = attempts[0]
        const count = attempts.length
        let successes = 0
        let duration = 0
        let tokens = 0
        let cost = 0
        for (const run of attempts) {
            if (run.status === 'success') successes++
            duration += run.durationMs
            for (const op of run.operations) {
                tokens += op.inputTokens + op.outputTokens
                cost += op.costUsd
            }
        }
        return {
            id,
            model,
            release: release ?? 'Unknown',
            count,
            successRate: (100 * successes) / count,
            meanMs: duration / count,
            meanTokens: tokens / count,
            meanCost: cost / count,
        }
    }).sort((a, b) => a.model.localeCompare(b.model) || a.release.localeCompare(b.release, 'en', { numeric: true }))
}

export function Comparison({ runs }: { runs: Generation[] }) {
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Generation performance by model and release</h2>
            </div>
            <div className="table-wrap">
                <table aria-label="Generation performance by model and release">
                    <caption>
                        Grouped by generation model. Rates and averages include failed and cancelled attempts.
                    </caption>
                    <thead>
                        <tr>
                            <th>Model</th>
                            <th>Service release</th>
                            <th>Attempts</th>
                            <th>Success rate</th>
                            <th>Mean time</th>
                            <th>Mean tokens</th>
                            <th>Mean cost (est. USD)</th>
                        </tr>
                    </thead>
                    <tbody>
                        {compare(runs).map((row) => (
                            <tr key={row.id}>
                                <td>{row.model}</td>
                                <td>{row.release}</td>
                                <td>{number(row.count)}</td>
                                <td>{number(row.successRate)}%</td>
                                <td>{number(row.meanMs)} ms</td>
                                <td>{number(row.meanTokens)}</td>
                                <td>
                                    {row.meanCost > 0 && row.meanCost < 0.00005
                                        ? '<$0.0001'
                                        : '$' + row.meanCost.toFixed(4)}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    )
}
