import { useState } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { Badge, GameIcon, number, dateTime, TextSearch } from './ui.tsx'
import type { Generation, Operation, Snapshot } from '../contracts.ts'
import './creation.css'

const hour = 3_600_000
const periods = new Map([
    [6, 'Last 6 hours'],
    [24, 'Last 24 hours'],
    [168, 'Last 7 days'],
    [720, 'Last 30 days'],
])
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const usd = (cost: number) => (cost > 0 && cost < 0.00005 ? '<$0.0001' : '$' + cost.toFixed(4))
const duration = (ms: number) => {
    if (ms > 0 && ms < 1) return '<1 ms'
    return ms >= 1000 ? (ms / 1000).toFixed(2) + ' s' : Math.round(ms) + ' ms'
}
const milliseconds = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 })
const tokens = (op: Operation) => op.inputTokens + op.outputTokens

function usage(operations: Operation[]) {
    return operations.reduce(
        (total, op) => {
            total.actual += tokens(op)
            total.cost += op.costUsd
            if (op.status === 'failed') total.failedSteps += tokens(op)
            if (op.retry) total.retried += tokens(op)
            return total
        },
        { actual: 0, cost: 0, failedSteps: 0, retried: 0 },
    )
}

const groups = ['Game', 'Player', 'Session', 'Model', 'Configuration', 'Service', 'Operation'] as const
type Group = (typeof groups)[number]

function byCall(group: Group) {
    return group === 'Service' || group === 'Operation' || group === 'Model' || group === 'Configuration'
}

export function sessionHistory(
    sessionId: string,
    { playerId, gameId }: { playerId?: string; gameId?: string },
    hours?: number,
) {
    const params = new URLSearchParams({ group: 'Session' })
    if (playerId) params.set('player', playerId)
    if (gameId) params.set('game', gameId)
    if (hours) params.set('hours', String(hours))
    return '#history/' + encodeURIComponent(sessionId) + '?' + params
}

function breakdown(runs: Generation[], group: Group) {
    // Charges belong to generations. Assigning them to individual calls would count them more than once.
    if (byCall(group)) {
        const rows = new Map<string, Operation[]>()
        for (const run of runs) {
            for (const op of run.operations) {
                if (op.source === 'span') continue
                const key = {
                    Service: op.service,
                    Operation: op.service + ' · ' + op.name,
                    Model: op.model ?? run.model,
                    Configuration: op.config ?? run.config,
                }[group]
                const items = rows.get(key)
                if (items) items.push(op)
                else rows.set(key, [op])
            }
        }
        return Array.from(rows, ([id, items]) => ({ id, items, charged: null, ...usage(items) }))
    }
    const rows = Map.groupBy(
        runs,
        (run) =>
            ({
                Game: run.gameId,
                Player: run.playerId,
                Session: JSON.stringify([run.gameId, run.playerId, run.sessionId]),
            })[group],
    )
    return Array.from(rows, ([id, items]) => ({
        id,
        items,
        session: group === 'Session' ? items[0] : undefined,
        charged: charges(items),
        ...usage(items.flatMap((r) => r.operations)),
    }))
}

function charges(runs: Generation[]) {
    return runs.reduce((n, r) => n + r.charged, 0)
}

function Status({ value }: { value: Generation['status'] }) {
    return (
        <Badge tone={value === 'success' ? 'green' : value === 'failed' ? 'red' : 'gray'}>
            {value[0].toUpperCase() + value.slice(1)}
        </Badge>
    )
}

function name(data: Snapshot, id: string, group?: string | null) {
    if (group === 'Session') return id
    if (group === 'Game') return data.games.find((g) => g.id === id)?.name ?? id
    if (group === 'Player') return data.players.find((p) => p.id === id)?.name ?? id
    return data.games.find((g) => g.id === id)?.name ?? data.players.find((p) => p.id === id)?.name ?? id
}

function Timeline({ run }: { run: Generation }) {
    const steps = new Map(run.operations.map((op, i) => [op.id, `#${i + 1} ${op.name}`]))
    // Calls can overlap or finish after the reported generation duration.
    const end = run.operations.reduce((latest, op) => Math.max(latest, op.startMs + op.durationMs), run.durationMs)
    const axis = end || 1
    return (
        <section className="panel ops-timeline">
            <div className="panel-head">
                <h2>Execution timeline</h2>
                <span>Generation · {duration(run.durationMs)}</span>
            </div>
            {run.operations.length > 0 && (
                <div className="ops-scale">
                    <span>Operation</span>
                    <span className="ops-axis">
                        <span>0 ms</span>
                        <span>{duration(end)}</span>
                    </span>
                    <span>Duration</span>
                    <span>Usage</span>
                    <span>Status</span>
                </div>
            )}
            {run.operations.map((op, i) => (
                <details key={i}>
                    <summary>
                        <ChevronRight size={16} />
                        <span>
                            <span className="muted">#{i + 1}</span> <b>{op.name}</b> {op.retry && '· Retry'}{' '}
                            {op.fallback && '· Fallback'}
                            {!!op.changes?.length &&
                                ` · ${op.changes.length} change${op.changes.length === 1 ? '' : 's'}`}
                            {op.error?.category === 'validation' && ' · Validation failed'}
                            <small>
                                {op.service} · +{duration(op.startMs)}
                            </small>
                        </span>
                        <span className="ops-span">
                            <i
                                data-service={op.service}
                                style={{
                                    left: `min(${(op.startMs / axis) * 100}%, 100% - 2px)`,
                                    width: (op.durationMs / axis) * 100 + '%',
                                }}
                            />
                        </span>
                        <span>{duration(op.durationMs)}</span>
                        <span>
                            {op.source === 'span' ? (
                                'Not reported'
                            ) : (
                                <>
                                    {number(tokens(op))} tokens<small>Est. {usd(op.costUsd)}</small>
                                </>
                            )}
                        </span>
                        <Status value={op.status} />
                    </summary>
                    <div className="ops-step">
                        <p>
                            <b>Step</b> {i + 1} of {run.operations.length} {op.id && <code>{op.id}</code>}
                            {op.parentSpanId && (
                                <>
                                    {' '}
                                    · <b>Parent span</b> <code>{op.parentSpanId}</code>
                                </>
                            )}
                            {' · '}
                            <b>Depends on</b>{' '}
                            {op.dependsOn?.map((id) => steps.get(id) ?? id).join(', ') ||
                                (op.dependsOn ? 'None' : 'Not recorded')}
                        </p>
                        <p>
                            <b>Start</b> +{milliseconds.format(op.startMs)} ms · <b>Duration</b>{' '}
                            {milliseconds.format(op.durationMs)} ms
                        </p>
                        {op.source === 'span' ? (
                            <p>Tool span · Model, configuration, tokens and cost were not reported.</p>
                        ) : (
                            <>
                                <p>
                                    Input <b>{number(op.inputTokens)}</b> ({number(op.cachedTokens)} cached) · Output{' '}
                                    <b>{number(op.outputTokens)}</b> ({number(op.reasoningTokens)} reasoning)
                                </p>
                                <p>
                                    <b>Model</b> {op.model ?? run.model} · <b>Configuration</b>{' '}
                                    {op.config ?? run.config}
                                </p>
                            </>
                        )}
                        {op.error && (
                            <p>
                                <b>Error</b> {op.error.category} · <code>{op.error.code}</code>
                            </p>
                        )}
                        {op.fallback && (
                            <p>
                                <b>Fallback</b> {op.fallback.strategy} · <b>Reason</b> {op.fallback.reason}
                            </p>
                        )}
                        {op.changes && (
                            <div>
                                <b>Asset and component changes</b>
                                {op.changes.length === 0 && ' · None'}
                                {op.changes.map((change, index) => (
                                    <p key={index}>
                                        {change.kind === 'asset' ? 'Asset' : 'Component'} {change.action} ·{' '}
                                        <code>{change.id}</code>
                                    </p>
                                ))}
                            </div>
                        )}
                        {op.input && (
                            <p>
                                <b>Parameters</b> <code>{op.input}</code>
                            </p>
                        )}
                        {op.output && (
                            <p>
                                <b>Result</b> <code>{op.output}</code>
                            </p>
                        )}
                    </div>
                </details>
            ))}
            {!run.operations.length && <p>No operations recorded.</p>}
        </section>
    )
}

function inPeriod(at: number, now: number, hours: number) {
    return at >= now - hours * hour && at <= now
}

function ConsumptionChart({ runs, now, hours }: { runs: Generation[]; now: number; hours: number }) {
    const slots = hours === 720 ? 10 : hours === 168 ? 7 : hours === 24 ? 12 : 6
    const width = (hours * hour) / slots
    const start = now - hours * hour
    const ticks = new Intl.DateTimeFormat(
        'en-GB',
        hours === 720
            ? { day: '2-digit', month: 'short' }
            : hours === 168
              ? { weekday: 'short' }
              : { hour: '2-digit', minute: '2-digit' },
    )
    const buckets = Array.from({ length: slots }, (_, i) => {
        const at = start + i * width
        const ops = runs
            .filter((r) => r.at >= at && (i === slots - 1 || r.at < at + width))
            .flatMap((r) => r.operations)
        const actual = usage(ops).actual
        const input = ops.reduce((sum, op) => sum + op.inputTokens, 0)
        return { at, actual, input }
    })
    const max = Math.max(1, ...buckets.map((b) => b.actual))
    return (
        <div className="token-chart" role="group" aria-label="AI tokens by period end">
            {buckets.map(({ at, actual, input }) => {
                const period = dateTime(at) + ' – ' + dateTime(at + width)
                const label = period + ' · ' + number(input) + ' input · ' + number(actual - input) + ' output'
                return (
                    <div key={at} aria-label={label} title={label} role="img">
                        <small>{compact.format(actual)}</small>
                        <span style={{ height: (actual / max) * 100 + '%' }}>
                            <i style={{ height: (input / (actual || 1)) * 100 + '%' }} />
                        </span>
                        <small>{ticks.format(at + width)}</small>
                    </div>
                )
            })}
        </div>
    )
}

function ExpensiveOperations({ runs }: { runs: Generation[] }) {
    const rows = runs.flatMap((run) => {
        const runCost = usage(run.operations).cost
        const groups = Map.groupBy(
            run.operations.filter((op) => op.source !== 'span'),
            (op) => op.service + ' · ' + op.name,
        )
        return Array.from(groups, ([operation, calls]) => ({
            operation,
            models: [...new Set(calls.map((op) => op.model ?? run.model))].join(', '),
            run,
            cost: usage(calls).cost,
            retryCost: usage(calls.filter((op) => op.retry)).cost,
            runCost,
        }))
    })
    const comparisons = Array.from(Map.groupBy(rows, (row) => row.operation).values()).flatMap((peers) => {
        peers.sort((a, b) => a.cost - b.cost)
        const mid = Math.floor(peers.length / 2)
        const median = peers.length % 2 ? peers[mid].cost : (peers[mid - 1].cost + peers[mid].cost) / 2
        return peers
            .filter((row) => row.cost > 0)
            .map((row) => ({
                ...row,
                median,
                expensive: peers.length >= 3 && row.cost >= 2 * median,
                // The same decimal costs can round differently when summed across all calls.
                costlyRetries:
                    row.retryCost > 0 &&
                    row.runCost - 4 * row.retryCost <= Number.EPSILON * row.runCost * row.run.operations.length,
            }))
    })
    const flagged = comparisons.filter((row) => row.expensive || row.costlyRetries)
    const ranked = (flagged.length ? flagged : comparisons).sort((a, b) => b.cost - a.cost)
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>Expensive operations</h2>
                <small>
                    {flagged.length
                        ? `${number(flagged.length)} flagged · highest costs first`
                        : 'No flags · highest costs first'}
                </small>
            </div>
            {ranked.length ? (
                <>
                    <div className="table-wrap">
                        <table aria-label="Expensive operations">
                            <thead>
                                <tr>
                                    <th>Operation per trace</th>
                                    <th>Trace</th>
                                    <th>Model</th>
                                    <th>Est. cost</th>
                                    <th>Median</th>
                                    <th>Retry cost</th>
                                </tr>
                            </thead>
                            <tbody>
                                {ranked
                                    .slice(0, 5)
                                    .map(
                                        ({
                                            operation,
                                            models,
                                            run,
                                            cost,
                                            median,
                                            retryCost,
                                            expensive,
                                            costlyRetries,
                                        }) => (
                                            <tr key={JSON.stringify([run.traceId, operation])}>
                                                <td>{operation}</td>
                                                <td>
                                                    <a href={'#traces/' + encodeURIComponent(run.traceId)}>
                                                        {run.traceId}
                                                    </a>
                                                </td>
                                                <td>{models}</td>
                                                <td>
                                                    {expensive ? (
                                                        <Badge tone="amber">{usd(cost)} · High</Badge>
                                                    ) : (
                                                        usd(cost)
                                                    )}
                                                </td>
                                                <td>{usd(median)}</td>
                                                <td>
                                                    {costlyRetries ? (
                                                        <Badge tone="amber">{usd(retryCost)} · High</Badge>
                                                    ) : (
                                                        usd(retryCost)
                                                    )}
                                                </td>
                                            </tr>
                                        ),
                                    )}
                            </tbody>
                        </table>
                    </div>
                    <div className="panel-head">
                        <small>
                            Up to 5 results. We flag costs at least twice the median for the same service and operation
                            across 3 or more traces, or retries costing at least 25% of the trace total.
                        </small>
                    </div>
                </>
            ) : (
                <p className="empty">No positive operation costs in this period.</p>
            )}
        </section>
    )
}

function Tokens({ data }: { data: Snapshot }) {
    const [hours, setHours] = useState(168)
    const [group, setGroup] = useState<Group>('Game')
    const runs = data.generations.filter((run) => inPeriod(run.at, data.now, hours))
    const totals = usage(runs.flatMap((r) => r.operations))
    const failed = usage(runs.filter((r) => r.status === 'failed').flatMap((r) => r.operations))
    const rows = breakdown(runs, group).sort((a, b) => b.cost - a.cost)
    const byStep = byCall(group)
    return (
        <>
            <div className="metrics">
                <section className="panel padded token-stat">
                    AI tokens<strong>{number(totals.actual)}</strong>Input and output
                </section>
                <section className="panel padded token-stat">
                    Charged to players<strong>{number(charges(runs))}</strong>
                    {number(runs.length)} generations
                </section>
                <section className="panel padded token-stat">
                    Estimated cost<strong>{usd(totals.cost)}</strong>USD across all models
                </section>
                <section className="panel padded token-stat">
                    AI tokens on failed runs<strong>{number(failed.actual)}</strong>
                    Across all runs · {number(totals.failedSteps)} tokens on failed steps · {number(totals.retried)}{' '}
                    tokens on all retries
                </section>
            </div>
            <section className="panel">
                <div className="panel-head">
                    <h2>AI token usage</h2>
                    <div className="toolbar">
                        <span className="token-key">Input</span>
                        <span className="token-key output">Output</span>
                        <select
                            aria-label="Usage period"
                            value={hours}
                            onChange={(e) => setHours(Number(e.target.value))}
                        >
                            {Array.from(periods, ([value, label]) => (
                                <option key={value} value={value}>
                                    {label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                {runs.length ? (
                    <ConsumptionChart runs={runs} hours={hours} now={data.now} />
                ) : (
                    <p className="empty">No usage in this period.</p>
                )}
            </section>
            <section className="panel">
                <div className="panel-head">
                    <h2>Cost breakdown</h2>
                    <label>
                        Group by{' '}
                        <select value={group} onChange={(e) => setGroup(e.target.value as Group)}>
                            {groups.map((key) => (
                                <option key={key}>{key}</option>
                            ))}
                        </select>
                    </label>
                </div>
                <div className="table-wrap">
                    <table aria-label="Cost breakdown">
                        <thead>
                            <tr>
                                <th>{group}</th>
                                <th>{byStep ? 'Calls' : 'Generations'}</th>
                                <th>Success</th>
                                <th>Avg. time</th>
                                <th>AI tokens</th>
                                <th>Retry tokens</th>
                                {!byStep && <th>Charged</th>}
                                <th>Est. cost</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row) => {
                                const items: (Operation | Generation)[] = row.items
                                const count = items.length
                                return (
                                    <tr key={row.id}>
                                        <td>
                                            {byStep ? (
                                                row.id
                                            ) : 'session' in row && row.session ? (
                                                <a href={sessionHistory(row.session.sessionId, row.session, hours)}>
                                                    {row.session.sessionId}
                                                    <small>
                                                        {name(data, row.session.gameId, 'Game')} ·{' '}
                                                        {name(data, row.session.playerId, 'Player')}
                                                    </small>
                                                </a>
                                            ) : (
                                                <a
                                                    href={
                                                        '#history/' +
                                                        encodeURIComponent(row.id) +
                                                        '?hours=' +
                                                        hours +
                                                        '&group=' +
                                                        group
                                                    }
                                                >
                                                    {name(data, row.id, group)}
                                                </a>
                                            )}
                                        </td>
                                        <td>{count}</td>
                                        <td>
                                            {Math.round(
                                                (items.filter((item) => item.status === 'success').length * 100) /
                                                    count,
                                            )}
                                            %
                                        </td>
                                        <td>
                                            {duration(items.reduce((sum, item) => sum + item.durationMs, 0) / count)}
                                        </td>
                                        <td>{number(row.actual)}</td>
                                        <td>{number(row.retried)}</td>
                                        {row.charged != null && <td>{number(row.charged)}</td>}
                                        <td>
                                            <b>{usd(row.cost)}</b>
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
                {!rows.length && <p className="empty">No costs in this period.</p>}
            </section>
            <ExpensiveOperations runs={runs} />
        </>
    )
}

function matchesGroup(run: Generation, group: string | null, id: string, params: URLSearchParams) {
    if (group === 'Session')
        return (
            run.sessionId === id &&
            (!params.has('player') || params.get('player') === run.playerId) &&
            (!params.has('game') || params.get('game') === run.gameId)
        )
    if (group === 'Player') return run.playerId === id
    if (group === 'Game') return run.gameId === id
    return [run.playerId, run.gameId, run.sessionId].includes(id)
}

const historyTime = new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    hourCycle: 'h23',
})

function History({
    data,
    id,
    runs,
    params,
}: {
    data: Snapshot
    id?: string
    runs: Generation[]
    params: URLSearchParams
}) {
    const [search, setSearch] = useState('')
    const [status, setStatus] = useState('')
    const [order, setOrder] = useState('newest')
    const hours = Number(params.get('hours'))
    const group = params.get('group')
    const period = periods.get(hours)
    const filters = [id && name(data, id, group), period].filter(Boolean).join(' · ')
    const rows = runs.filter((r) => {
        if (id && !matchesGroup(r, group, id, params)) return false
        if (period && !inPeriod(r.at, data.now, hours)) return false
        if (status && r.status !== status) return false
        const fields = [
            r.prompt,
            r.model,
            r.config,
            r.sessionId,
            r.traceId,
            r.playerId,
            r.gameId,
            r.version,
            name(data, r.playerId),
            name(data, r.gameId),
            ...r.operations.flatMap((op) => [op.name, op.model, op.config]),
        ]
        return fields.join(' ').toLowerCase().includes(search.trim().toLowerCase())
    })
    if (order === 'oldest') rows.sort((a, b) => a.at - b.at)
    return (
        <section className="panel">
            <div className="toolbar padded">
                <TextSearch
                    label="Search generations"
                    placeholder="Search games, traces, models or settings"
                    value={search}
                    set={setSearch}
                />
                <select aria-label="Generation status" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">All statuses</option>
                    <option value="success">Success</option>
                    <option value="failed">Failed</option>
                    <option value="cancelled">Cancelled</option>
                </select>
                <select aria-label="Generation order" value={order} onChange={(e) => setOrder(e.target.value)}>
                    <option value="newest">Newest first</option>
                    <option value="oldest">Oldest first</option>
                </select>
                {filters && (
                    <a className="button" href="#history">
                        Clear filter · {filters} ×
                    </a>
                )}
            </div>
            <div className="table-wrap">
                <table className="creation-history">
                    <thead>
                        <tr>
                            <th>Game / Creator</th>
                            <th>Generation</th>
                            <th>Status</th>
                            <th>Model / Time</th>
                            <th>AI tokens</th>
                            <th>Est. cost</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((run) => {
                            const { actual, cost } = usage(run.operations)
                            return (
                                <tr key={run.traceId}>
                                    <td>
                                        <div className="creation-game">
                                            <GameIcon id={run.gameId} />
                                            <span>
                                                <a href={'#games/' + encodeURIComponent(run.gameId)}>
                                                    {name(data, run.gameId)}
                                                </a>
                                                <small>
                                                    <a href={'#players/' + run.playerId}>{name(data, run.playerId)}</a>
                                                </small>
                                            </span>
                                        </div>
                                    </td>
                                    <td>
                                        <a className="creation-prompt" href={'#traces/' + run.traceId}>
                                            {run.prompt ?? run.traceId}
                                        </a>
                                        <small>
                                            {historyTime.format(run.at)} · {run.version ?? 'No version'}
                                        </small>
                                    </td>
                                    <td>
                                        <Status value={run.status} />
                                    </td>
                                    <td>
                                        {[
                                            ...new Set([
                                                run.model,
                                                ...run.operations.map((op) => op.model ?? run.model),
                                            ]),
                                        ].join(', ')}
                                        <small>{duration(run.durationMs)}</small>
                                    </td>
                                    <td>
                                        {number(actual)}
                                        <small>{number(run.charged)} charged</small>
                                    </td>
                                    <td>
                                        {usd(cost)}
                                        <small>
                                            <a href={'#traces/' + run.traceId}>View trace ↗</a>
                                        </small>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            {!rows.length && <div className="empty">No generations match these filters.</div>}
        </section>
    )
}

function Trace({ data, run, runs }: { data: Snapshot; run: Generation; runs: Generation[] }) {
    const { actual, cost } = usage(run.operations)
    return (
        <>
            <div className="toolbar">
                <select
                    className="trace-picker"
                    aria-label="Generation trace"
                    value={run.traceId}
                    onChange={(e) => {
                        location.hash = 'traces/' + e.target.value
                    }}
                >
                    {runs.map((r) => (
                        <option key={r.traceId} value={r.traceId}>
                            {r.traceId} · {name(data, r.gameId)} · {dateTime(r.at)}
                        </option>
                    ))}
                </select>
                <a className="button" href={'#logs/' + (run.requestTraceId ?? run.traceId)}>
                    View logs <ArrowUpRight size={15} />
                </a>
            </div>
            <section className="panel padded trace-summary">
                <div className="toolbar">
                    <GameIcon id={run.gameId} />
                    <h2>
                        <a href={'#games/' + encodeURIComponent(run.gameId)}>{name(data, run.gameId)}</a> {run.version}
                    </h2>
                    <Status value={run.status} />
                </div>
                {data.role !== 'admin' ? (
                    <p className="muted">Prompt and operation details are restricted.</p>
                ) : run.detailsExpired ? (
                    <p className="muted">Request and response expired after 7 days.</p>
                ) : (
                    <>
                        <p>
                            <b>Request</b>{' '}
                            {run.request ? (run.request.kind === 'forma' ? 'Forma' : 'Studio') : 'Details unavailable'}
                            {run.request?.imageCount !== undefined &&
                                ` · ${number(run.request.imageCount)} ${run.request.imageCount === 1 ? 'image' : 'images'}`}
                        </p>
                        <p>
                            <b>Prompt</b> <span>{run.prompt || 'Unavailable'}</span>
                        </p>
                        <p className="muted">
                            <b>Response</b> {run.response || 'Unavailable'}
                        </p>
                    </>
                )}
                <dl>
                    <div>
                        <dt>Creator</dt>
                        <dd>
                            <a href={'#players/' + run.playerId}>{name(data, run.playerId)}</a>
                        </dd>
                    </div>
                    <div>
                        <dt>Session</dt>
                        <dd>
                            <a href={sessionHistory(run.sessionId, run)}>{run.sessionId}</a>
                        </dd>
                    </div>
                    <div>
                        <dt>Model · Configuration</dt>
                        <dd>
                            {run.model} · {run.config || 'Unavailable'}
                        </dd>
                    </div>
                    <div>
                        <dt>AI tokens</dt>
                        <dd>
                            {number(actual)} · {number(run.charged)} charged
                        </dd>
                    </div>
                    <div>
                        <dt>Estimated cost</dt>
                        <dd>{usd(cost)}</dd>
                    </div>
                </dl>
            </section>
            <Timeline key={run.traceId} run={run} />
        </>
    )
}

export function Creation({
    page,
    id,
    data,
    params,
}: {
    page: 'tokens' | 'history' | 'traces'
    id?: string
    data: Snapshot
    params: URLSearchParams
}) {
    if (data.role === 'viewer') return <div className="panel empty">Creation data requires moderator access.</div>
    if (page === 'tokens') return <Tokens data={data} />
    const runs = data.generations.toSorted((a, b) => b.at - a.at)
    if (page === 'history') return <History data={data} id={id} runs={runs} params={params} />
    const run = id ? runs.find((r) => r.traceId === id) : runs[0]
    return run ? (
        <Trace data={data} run={run} runs={runs} />
    ) : (
        <div className="panel empty">
            Trace unavailable. <a href="#history">View creation history</a>
        </div>
    )
}
