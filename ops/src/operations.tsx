import { useMemo, useState } from 'react'
import type { Generation } from '../contracts.ts'
import { number } from './ui.tsx'

const rankings = {
    calls: 'Most calls',
    meanMs: 'Highest mean time',
    p95Ms: 'Highest P95 time',
    cost: 'Highest total cost',
    meanCost: 'Highest mean cost',
}
type Ranking = keyof typeof rankings

const usd = (cost: number) => (cost > 0 && cost < 0.00005 ? '<$0.0001' : '$' + cost.toFixed(4))
const time = (ms: number) => (ms > 0 && ms < 0.005 ? '<0.01 ms' : number(ms) + ' ms')

function summarize(runs: Generation[]) {
    const operations = runs.flatMap((run) =>
        run.operations.filter((op) => op.service === 'Forma' || op.service === 'Kern'),
    )
    const groups = Map.groupBy(operations, (op) => op.service + ':' + op.name)
    return Array.from(groups, ([id, items]) => {
        const { service, name } = items[0]
        const calls = items.length
        const times = items.map((op) => op.durationMs).sort((a, b) => a - b)
        const cost = items.reduce((sum, op) => sum + op.costUsd, 0)
        return {
            id,
            service,
            name,
            calls,
            retries: items.filter((op) => op.retry).length,
            meanMs: times.reduce((sum, ms) => sum + ms, 0) / calls,
            p95Ms: times[Math.ceil(calls * 0.95) - 1],
            cost,
            meanCost: cost / calls,
        }
    })
}

export function Operations({ runs }: { runs: Generation[] }) {
    const [rank, setRank] = useState<Ranking>('calls')
    const summary = useMemo(() => summarize(runs), [runs])
    const rows = summary.toSorted((a, b) => b[rank] - a[rank] || a.id.localeCompare(b.id))
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Forma and Kern operations</h2>
                <label>
                    Rank operations by{' '}
                    <select value={rank} onChange={(event) => setRank(event.target.value as Ranking)}>
                        {Object.entries(rankings).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </select>
                </label>
            </div>
            {rows.length ? (
                <div className="table-wrap">
                    <table aria-label="Forma and Kern operations">
                        <thead>
                            <tr>
                                <th>Service</th>
                                <th>Operation</th>
                                <th>Calls</th>
                                <th>Retries</th>
                                <th>Mean time</th>
                                <th>P95 time</th>
                                <th>Total cost (est. USD)</th>
                                <th>Mean cost (est. USD)</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => (
                                <tr key={row.id}>
                                    <td>{row.service}</td>
                                    <td>{row.name}</td>
                                    <td>{number(row.calls)}</td>
                                    <td>{number(row.retries)}</td>
                                    <td>{time(row.meanMs)}</td>
                                    <td>{time(row.p95Ms)}</td>
                                    <td>{usd(row.cost)}</td>
                                    <td>{usd(row.meanCost)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="empty">No Forma or Kern operations recorded.</p>
            )}
        </section>
    )
}
