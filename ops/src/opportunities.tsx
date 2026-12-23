import type { Generation } from '../contracts.ts'
import { number } from './ui.tsx'

function opportunities(runs: Generation[]) {
    const calls = runs.flatMap(({ traceId, operations }) => operations.map((op) => ({ traceId, op })))
    const byOperation = Map.groupBy(calls, ({ op }) => JSON.stringify([op.service, op.name]))
    const groups = Array.from(byOperation.values(), (items) => {
        const { service, name } = items[0].op
        const retries = items.filter(({ op }) => op.retry)
        const failures = items.filter(({ op }) => op.status === 'failed' && op.error?.category === 'validation')
        return {
            operation: service + ' · ' + name,
            inputs: items.reduce((sum, { op }) => sum + op.inputTokens - op.cachedTokens, 0),
            inputTrace: items.find(({ op }) => op.inputTokens > op.cachedTokens)?.traceId,
            retryTokens: retries.reduce((sum, { op }) => sum + op.inputTokens + op.outputTokens, 0),
            retryTrace: retries.find(({ op }) => op.inputTokens + op.outputTokens > 0)?.traceId,
            failures: failures.length,
            failureTrace: failures[0]?.traceId,
            code: failures[0]?.op.error?.code,
        }
    })
    const input = groups.sort((a, b) => b.inputs - a.inputs)[0]
    const retry = groups.sort((a, b) => b.retryTokens - a.retryTokens)[0]
    const validation = groups.sort((a, b) => b.failures - a.failures)[0]
    const rows = []
    if (input?.inputTrace)
        rows.push({
            operation: input.operation,
            action: 'Test a shorter prompt and compare output quality.',
            impact: number(input.inputs) + ' uncached input tokens',
            trace: input.inputTrace,
        })
    if (retry?.retryTrace)
        rows.push({
            operation: retry.operation,
            action: 'Check which errors triggered retries and whether they recovered.',
            impact: number(retry.retryTokens) + ' tokens spent on retries',
            trace: retry.retryTrace,
        })
    if (validation?.failureTrace)
        rows.push({
            operation: validation.operation,
            action: 'Add a regression test for ' + validation.code + '.',
            impact:
                number(validation.failures) +
                (validation.failures === 1 ? ' validation failure' : ' validation failures'),
            trace: validation.failureTrace,
        })
    return rows
}

export function Opportunities({ runs }: { runs: Generation[] }) {
    const rows = opportunities(runs)
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Generation opportunities</h2>
                <small>Top operation per metric. Usage may overlap. Potential savings are unknown.</small>
            </div>
            {rows.length ? (
                <div className="table-wrap">
                    <table aria-label="Generation opportunities">
                        <thead>
                            <tr>
                                <th>Operation and next step</th>
                                <th>Observed impact</th>
                                <th>Example trace</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(({ operation, action, impact, trace }) => (
                                <tr key={action}>
                                    <td>
                                        {operation}
                                        <small style={{ whiteSpace: 'normal' }}>{action}</small>
                                    </td>
                                    <td>{impact}</td>
                                    <td>
                                        <a href={'#traces/' + encodeURIComponent(trace)}>{trace}</a>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="empty">No uncached input tokens, retry tokens or validation failures recorded.</p>
            )}
        </section>
    )
}
