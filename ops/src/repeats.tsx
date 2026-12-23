import type { Generation } from '../contracts.ts'
import { number } from './ui.tsx'

function repeatedCalls(run: Generation) {
    const groups = new Map<string, { operation: string; steps: number[]; tokens: number; cost: number }>()
    if (!run.detailsExpired) {
        const calls = run.operations.map((op, index) => ({ op, step: index + 1 }))
        for (const { op, step } of calls.sort((a, b) => a.op.startMs - b.op.startMs)) {
            if (op.retry || op.fallback || !op.input.trim()) continue
            const model = op.model ?? run.model
            const config = op.config ?? run.config
            if ([op.input, model, config].some((value) => /\[redacted\]/i.test(value))) continue
            const dependencies = op.dependsOn?.toSorted()
            const key = JSON.stringify([op.service, op.name, model, config, dependencies, op.input])
            const group = groups.get(key)
            if (group) {
                group.steps.push(step)
                group.tokens += op.inputTokens + op.outputTokens
                group.cost += op.costUsd
            } else {
                groups.set(key, { operation: op.service + ' · ' + op.name, steps: [step], tokens: 0, cost: 0 })
            }
        }
    }
    return Array.from(groups.values())
        .filter((group) => group.steps.length > 1)
        .map((group) => ({ ...group, traceId: run.traceId }))
}

export function Repeats({ runs }: { runs: Generation[] }) {
    const rows = runs.flatMap(repeatedCalls).sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
    const repeats = rows.reduce((total, row) => total + row.steps.length - 1, 0)
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Possible duplicate calls</h2>
                <small>
                    {number(repeats)} extra {repeats === 1 ? 'call' : 'calls'} · retries and fallbacks excluded
                </small>
            </div>
            {rows.length ? (
                <div className="table-wrap">
                    <table aria-label="Possible duplicate calls">
                        <caption>
                            Matching inputs, settings and dependencies within a trace. Estimates count calls after the
                            first.
                        </caption>
                        <thead>
                            <tr>
                                <th>Operation</th>
                                <th>Trace</th>
                                <th>Matching steps</th>
                                <th>Extra calls</th>
                                <th>Extra tokens</th>
                                <th>Est. extra cost</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(({ traceId, operation, steps, tokens, cost }) => (
                                <tr key={JSON.stringify([traceId, steps[0]])}>
                                    <td>{operation}</td>
                                    <td>
                                        <a href={'#traces/' + encodeURIComponent(traceId)}>{traceId}</a>
                                    </td>
                                    <td>#{steps.join(', #')}</td>
                                    <td>{number(steps.length - 1)}</td>
                                    <td>{number(tokens)}</td>
                                    <td>{cost > 0 && cost < 0.00005 ? '<$0.0001' : '$' + cost.toFixed(4)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="empty">No repeated calls found in the available inputs.</div>
            )}
        </section>
    )
}
