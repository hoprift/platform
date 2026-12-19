import { useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Snapshot } from '../contracts.ts'
import { Badge, dateTime, time, TextSearch } from './ui.tsx'

function Filter({
    label,
    value,
    set,
    options,
}: {
    label: string
    value: string
    set: (value: string) => void
    options: (string | undefined)[]
}) {
    return (
        <select value={value} onChange={(event) => set(event.target.value)} aria-label={label}>
            <option value="">All {label.toLowerCase()}</option>
            {[...new Set(options)].filter(Boolean).map((option) => (
                <option key={option}>{option}</option>
            ))}
        </select>
    )
}

export function Logs({ data, id, live }: { data: Snapshot; id?: string; live: boolean }) {
    const [paused, setPaused] = useState<Snapshot>()
    const { logs, games, players, generations, now } = paused ?? data
    const [q, setQ] = useState(id ?? '')
    const [service, setService] = useState('')
    const [game, setGame] = useState('')
    const [level, setLevel] = useState('')
    const [range, setRange] = useState(0)
    const rows = logs.filter(
        (log) =>
            (!range || log.at >= now - range * 60_000) &&
            (!service || log.service === service) &&
            (!level || log.level === level) &&
            (!game || log.gameId === game) &&
            [
                log.message,
                log.traceId,
                log.details,
                log.sessionId,
                log.playerId,
                players.find((p) => p.id === log.playerId)?.name,
            ]
                .join(' ')
                .toLowerCase()
                .includes(q.trim().toLowerCase()),
    )
    return (
        <section className="panel">
            <div className="panel-head">
                <div className="toolbar">
                    <Badge tone={paused || !live ? 'gray' : 'green'}>
                        {paused ? 'Paused' : live ? 'Live' : 'Offline'}
                    </Badge>
                    <span className="muted">
                        {rows.length} entries · {time(now)}
                    </span>
                </div>
                <button onClick={() => setPaused(paused ? undefined : data)}>
                    {paused ? (
                        <>
                            <Play size={15} />
                            Resume
                        </>
                    ) : (
                        <>
                            <Pause size={15} />
                            Pause
                        </>
                    )}
                </button>
            </div>
            <div className="toolbar padded log-controls">
                <TextSearch label="Search logs" value={q} set={setQ} placeholder="Message, trace, player or session" />
                <Filter label="Services" options={logs.map((l) => l.service)} value={service} set={setService} />
                <Filter label="Levels" options={['info', 'warn', 'error']} value={level} set={setLevel} />
                <select aria-label="Game" value={game} onChange={(event) => setGame(event.target.value)}>
                    <option value="">All games</option>
                    {games.map((g) => (
                        <option key={g.id} value={g.id}>
                            {g.name}
                        </option>
                    ))}
                </select>
                <select
                    aria-label="Log period"
                    value={range}
                    onChange={(event) => setRange(Number(event.target.value))}
                >
                    <option value={0}>All time</option>
                    <option value={15}>Last 15 minutes</option>
                    <option value={60}>Last hour</option>
                    <option value={1440}>Last 24 hours</option>
                </select>
            </div>
            <div className="table-wrap">
                <table className="logs">
                    <thead>
                        <tr>
                            <th>Time</th>
                            <th>Level</th>
                            <th>Service</th>
                            <th>Message</th>
                            <th>Trace</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((log) => {
                            const trace = generations.find((g) => g.traceId === log.traceId)
                            return (
                                <tr key={log.traceId + '-' + log.at}>
                                    <td className="mono" title={dateTime(log.at)}>
                                        {new Date(log.at).toLocaleDateString('en-GB', {
                                            day: 'numeric',
                                            month: 'short',
                                        })}{' '}
                                        {time(log.at)}
                                    </td>
                                    <td>
                                        <Badge
                                            tone={
                                                log.level === 'error' ? 'red' : log.level === 'warn' ? 'amber' : 'blue'
                                            }
                                        >
                                            {log.level}
                                        </Badge>
                                    </td>
                                    <td>{log.service}</td>
                                    <td>
                                        {log.details ? (
                                            <details>
                                                <summary>{log.message}</summary>
                                                <pre>{log.details}</pre>
                                            </details>
                                        ) : (
                                            log.message
                                        )}
                                        <div className="log-links">
                                            {log.gameId && (
                                                <a href={'#games/' + log.gameId}>
                                                    {games.find((g) => g.id === log.gameId)?.name ?? log.gameId}
                                                </a>
                                            )}
                                            {log.playerId && <a href={'#players/' + log.playerId}>{log.playerId}</a>}
                                            {log.sessionId && <a href={'#history/' + log.sessionId}>{log.sessionId}</a>}
                                        </div>
                                    </td>
                                    <td className="mono">
                                        {trace ? <a href={'#traces/' + trace.traceId}>{log.traceId}</a> : log.traceId}
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            {!rows.length && <p className="empty">No log entries match these filters.</p>}
        </section>
    )
}

export function Audit({ data }: { data: Snapshot }) {
    const [query, setQuery] = useState('')
    const [action, setAction] = useState('')
    const [outcome, setOutcome] = useState('')
    const rows = data.audit.filter(
        (entry) =>
            (!action || entry.action === action) &&
            (!outcome || entry.success === (outcome === 'Success')) &&
            [
                entry.actor,
                entry.reason,
                entry.targetId,
                entry.targetType,
                entry.traceId,
                entry.action,
                entry.before,
                entry.after,
            ]
                .join(' ')
                .toLowerCase()
                .includes(query.trim().toLowerCase()),
    )
    return (
        <section className="panel">
            <div className="toolbar padded">
                <TextSearch
                    label="Search audit log"
                    value={query}
                    set={setQuery}
                    placeholder="Actor, target, reason or request ID"
                />
                <Filter
                    label="Actions"
                    value={action}
                    set={setAction}
                    options={data.audit.map((entry) => entry.action)}
                />
                <Filter label="Outcomes" value={outcome} set={setOutcome} options={['Success', 'Failure']} />
            </div>
            <div className="table-wrap">
                <table className="audit">
                    <thead>
                        <tr>
                            <th>Time / Actor</th>
                            <th>Action / Target</th>
                            <th>Reason and changes</th>
                            <th>Outcome</th>
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((entry) => (
                            <tr key={entry.traceId}>
                                <td>
                                    {dateTime(entry.at)}
                                    <small>{entry.actor}</small>
                                </td>
                                <td>
                                    {entry.action}
                                    <small>
                                        {entry.targetType === 'console' ? (
                                            entry.targetId
                                        ) : (
                                            <a href={'#' + entry.targetType + 's/' + entry.targetId}>
                                                {entry.targetId}
                                            </a>
                                        )}
                                    </small>
                                </td>
                                <td>
                                    {entry.reason}
                                    {entry.before && (
                                        <small>
                                            {entry.before} → {entry.after}
                                        </small>
                                    )}
                                    <small className="mono">{entry.traceId}</small>
                                </td>
                                <td>
                                    <Badge tone={entry.success ? 'green' : 'red'}>
                                        {entry.success ? 'Success' : 'Failure'}
                                    </Badge>
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {!rows.length && <p className="empty">No audit records match these filters.</p>}
        </section>
    )
}
