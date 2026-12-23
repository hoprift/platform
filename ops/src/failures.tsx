import type { Generation } from '../contracts.ts'
import { number } from './ui.tsx'

function recurringFailures(runs: Generation[]) {
    const groups = new Map<
        string,
        { service: string; name: string; category: string; code: string; traces: Set<string> }
    >()
    for (const run of runs) {
        if (run.status !== 'failed') continue
        for (const { service, name, status, error } of run.operations) {
            if (status !== 'failed' || !error) continue
            const { category, code } = error
            const key = JSON.stringify([service, name, category, code])
            const group = groups.get(key)
            if (group) group.traces.add(run.traceId)
            else groups.set(key, { service, name, category, code, traces: new Set([run.traceId]) })
        }
    }
    return Array.from(groups)
        .filter(([, group]) => group.traces.size > 1)
        .sort(([, a], [, b]) => b.traces.size - a.traces.size)
}

export function Failures({ runs }: { runs: Generation[] }) {
    const rows = recurringFailures(runs)
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Recurring generation failures</h2>
                <small>Operation errors recorded in at least two failed generations</small>
            </div>
            {rows.length ? (
                <div className="table-wrap">
                    <table aria-label="Recurring generation failures">
                        <thead>
                            <tr>
                                <th>Service</th>
                                <th>Operation</th>
                                <th>Category</th>
                                <th>Error code</th>
                                <th>Affected generations</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map(([key, { service, name, category, code, traces }]) => (
                                <tr key={key}>
                                    <td>{service}</td>
                                    <td>{name}</td>
                                    <td>{category}</td>
                                    <td>
                                        <code>{code}</code>
                                    </td>
                                    <td>
                                        <details>
                                            <summary>{number(traces.size)} traces</summary>
                                            {Array.from(traces, (id) => (
                                                <div key={id}>
                                                    <a href={'#traces/' + encodeURIComponent(id)}>{id}</a>
                                                </div>
                                            ))}
                                        </details>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p className="empty">No recurring failures found among recorded error codes.</p>
            )}
        </section>
    )
}
