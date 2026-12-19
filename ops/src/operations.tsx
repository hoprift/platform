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
        const priced = items.filter((op) => op.source !== 'span')
        const cost = priced.length ? priced.reduce((sum, op) => sum + op.costUsd, 0) : null
        return {
            id,
            service,
            name,
            calls,
            retries: items.filter((op) => op.retry).length,
            meanMs: times.reduce((sum, ms) => sum + ms, 0) / calls,
            p95Ms: times[Math.ceil(calls * 0.95) - 1],
            cost,
            meanCost: cost === null ? null : cost / priced.length,
        }
    })
}

export function Operations({ runs }: { runs: Generation[] }) {
    const [rank, setRank] = useState<Ranking>('calls')
    const summary = useMemo(() => summarize(runs), [runs])
    const rows = summary.toSorted((a, b) => (b[rank] ?? -1) - (a[rank] ?? -1) || a.id.localeCompare(b.id))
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
                        {runs.some((run) => run.operations.some((op) => op.source === 'span')) && (
                            <caption>
                                Costs include only calls that reported usage. Tool spans contribute to call counts and
                                timing.
                            </caption>
                        )}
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
                                    <td>{row.cost === null ? '—' : usd(row.cost)}</td>
                                    <td>{row.meanCost === null ? '—' : usd(row.meanCost)}</td>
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
