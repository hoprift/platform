import { useState } from 'react'
import { Pause, Play } from 'lucide-react'
import type { Generation, LogEntry, Snapshot } from '../contracts.ts'
import { sessionHistory } from './creation.tsx'
import { useLiveLogs } from './live-logs.ts'
import { Badge, dateTime, time, TextSearch } from './ui.tsx'

function recordLabel(id: string, name?: string) {
    return name && name !== id ? `${name} (${id})` : id
}

function Filter({
    label,
    value,
    set,
    options,
    names,
}: {
    label: string
    value: string
    set: (value: string) => void
    options: (string | undefined)[]
    names?: Map<string, string>
}) {
    return (
        <select value={value} onChange={(event) => set(event.target.value)} aria-label={label}>
            <option value="">All {label.toLowerCase()}</option>
            {[...new Set([...options, value])].map(
                (option) =>
                    option && (
                        <option key={option} value={option}>
                            {recordLabel(option, names?.get(option))}
                        </option>
                    ),
            )}
        </select>
    )
}

function requestOutcomes(log: LogEntry) {
    const timeout = log.timeout || log.statusCode === 408 || log.statusCode === 504
    const failed = timeout || (log.statusCode ?? 0) >= 400 || (log.level === 'error' && log.durationMs !== undefined)
    const outcomes: string[] = []
    if (failed) outcomes.push('Failed')
    if (log.retry) outcomes.push('Retry')
    if (timeout) outcomes.push('Timeout')
    return outcomes
}

// HTTP request logs may cover multiple generations. Only infer shared identifiers.
function correlateLogs({ logs, generations, role }: Snapshot) {
    const byTrace = new Map<string, Generation[]>()
    if (role !== 'viewer') {
        for (const run of generations) {
            for (const id of new Set([run.traceId, run.requestTraceId])) {
                if (!id) continue
                const matches = byTrace.get(id) ?? []
                matches.push(run)
                byTrace.set(id, matches)
            }
        }
    }
    return logs.map((log) => {
        const matches = (byTrace.get(log.traceId) ?? []).filter(
            (run) =>
                (!log.gameId || log.gameId === run.gameId) &&
                (!log.playerId || log.playerId === run.playerId) &&
                (!log.sessionId || log.sessionId === run.sessionId),
        )
        function shared(key: 'gameId' | 'playerId' | 'sessionId') {
            const first = matches[0]?.[key]
            return matches.every((run) => run[key] === first) ? first : undefined
        }
        return {
            ...log,
            gameId: log.gameId ?? shared('gameId'),
            playerId: log.playerId ?? shared('playerId'),
            sessionId: log.sessionId ?? shared('sessionId'),
            generationIds: matches.map((run) => run.traceId),
        }
    })
}

export function Logs({ data, id, live }: { data: Snapshot; id?: string; live: boolean }) {
    data = useLiveLogs(data, live)
    const [paused, setPaused] = useState<Snapshot>()
    const { games, players, now } = paused ?? data
    const logs = correlateLogs(paused ?? data)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    async function older() {
        const base = paused ?? data
        if (!base.logCursor || loading) return
        setLoading(true)
        setError('')
        try {
            const response = await fetch('/api/ops/logs?before=' + base.logCursor, {
                cache: 'no-store',
                signal: AbortSignal.timeout(10000),
            })
            if (response.status === 401 || response.status === 403)
                return window.dispatchEvent(new Event('ops-session-expired'))
            if (!response.ok) throw Error()
            const page: Pick<Snapshot, 'logs' | 'logCursor' | 'actor' | 'role' | 'environment'> = await response.json()
            if (page.actor !== base.actor || page.role !== base.role || page.environment !== base.environment)
                return window.dispatchEvent(new Event('ops-session-expired'))
            setPaused({ ...base, logCursor: page.logCursor, logs: [...base.logs, ...page.logs] })
        } catch {
            setError('Could not load earlier entries. Try again.')
        } finally {
            setLoading(false)
        }
    }
    const [q, setQ] = useState(id ?? '')
    const [traceId, setTraceId] = useState<string>()
    const [service, setService] = useState('')
    const [game, setGame] = useState('')
    const [level, setLevel] = useState('')
    const [outcome, setOutcome] = useState('')
    const [player, setPlayer] = useState('')
    const [session, setSession] = useState('')
    const [range, setRange] = useState('0')
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')
    const custom = range === 'custom'
    const start = custom
        ? from
            ? Date.parse(from)
            : -Infinity
        : range === '0'
          ? -Infinity
          : now - Number(range) * 60_000
    // Include every event in the selected end minute.
    const end = custom && to ? Date.parse(to) + 60_000 : Infinity
    const query = q.trim().toLowerCase()
    // A trace can cross service, identity and time filters. Keep them for the return trip.
    const rows = traceId
        ? logs.filter((log) => log.traceId === traceId)
        : logs.filter(
              (log) =>
                  log.at >= start &&
                  log.at < end &&
                  (!player || log.playerId === player) &&
                  (!session || log.sessionId === session) &&
                  (!service || log.service === service) &&
                  (!level || log.level === level) &&
                  (!outcome || requestOutcomes(log).includes(outcome)) &&
                  (!game || log.gameId === game) &&
                  (!query ||
                      [
                          log.service,
                          log.level,
                          log.gameId,
                          games.find((g) => g.id === log.gameId)?.name,
                          log.message,
                          log.statusCode,
                          log.traceId,
                          log.details,
                          log.exception?.type,
                          log.exception?.code,
                          log.exception?.message,
                          log.spanId,
                          log.parentSpanId,
                          log.sessionId,
                          log.playerId,
                          players.find((p) => p.id === log.playerId)?.name,
                      ]
                          .join(' ')
                          .toLowerCase()
                          .includes(query)),
          )
    const occurrences = new Map<string, number>()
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
                {error && <span role="alert">{error}</span>}
                {(paused ?? data).logCursor && (
                    <button disabled={loading} onClick={older}>
                        {loading ? 'Loading…' : paused ? 'Load earlier entries' : 'Pause and load earlier entries'}
                    </button>
                )}
                <button disabled={loading} onClick={() => setPaused(paused ? undefined : data)}>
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
                {traceId ? (
                    <>
                        <span className="mono">Trace {traceId} · All services</span>
                        <button onClick={() => setTraceId(undefined)}>Clear trace</button>
                    </>
                ) : (
                    <>
                        <TextSearch label="Search logs" value={q} set={setQ} placeholder="Message, trace or game" />
                        <Filter
                            label="Services"
                            options={logs.map((l) => l.service)}
                            value={service}
                            set={setService}
                        />
                        <Filter label="Levels" options={['info', 'warn', 'error']} value={level} set={setLevel} />
                        <Filter
                            label="Outcomes"
                            options={['Failed', 'Retry', 'Timeout']}
                            value={outcome}
                            set={setOutcome}
                        />
                        <Filter
                            label="Game"
                            value={game}
                            set={setGame}
                            options={[...games.map((g) => g.id), ...logs.map((l) => l.gameId)]}
                            names={new Map(games.map((g) => [g.id, g.name]))}
                        />
                        {data.role !== 'viewer' && (
                            <>
                                <Filter
                                    label="Players"
                                    options={logs.map((l) => l.playerId)}
                                    names={new Map(players.map((p) => [p.id, p.name]))}
                                    value={player}
                                    set={setPlayer}
                                />
                                <Filter
                                    label="Sessions"
                                    options={logs.map((l) => l.sessionId)}
                                    value={session}
                                    set={setSession}
                                />
                            </>
                        )}
                        <select
                            aria-label="Log period"
                            value={range}
                            onChange={(event) => setRange(event.target.value)}
                        >
                            <option value={0}>All time</option>
                            <option value={15}>Last 15 minutes</option>
                            <option value={60}>Last hour</option>
                            <option value={1440}>Last 24 hours</option>
                            <option value="custom">Custom range</option>
                        </select>
                        {custom && (
                            <>
                                <label>
                                    From{' '}
                                    <input
                                        type="datetime-local"
                                        value={from}
                                        max={to}
                                        onChange={(event) => setFrom(event.target.value)}
                                    />
                                </label>
                                <label>
                                    To{' '}
                                    <input
                                        type="datetime-local"
                                        value={to}
                                        min={from}
                                        onChange={(event) => setTo(event.target.value)}
                                    />
                                </label>
                                {start >= end && <span role="alert">End time must be at or after start time.</span>}
                            </>
                        )}
                    </>
                )}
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
                            const request = requestOutcomes(log)
                            if (log.statusCode !== undefined) request.push(`HTTP ${log.statusCode}`)
                            if (log.durationMs !== undefined) request.push(`${log.durationMs} ms`)
                            const key = JSON.stringify([log.traceId, log.at, log.service, log.spanId, log.message])
                            const occurrence = occurrences.get(key) ?? 0
                            occurrences.set(key, occurrence + 1)
                            return (
                                <tr key={key + occurrence}>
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
                                        {log.exception || log.details ? (
                                            <details>
                                                <summary>{log.message}</summary>
                                                {log.exception && (
                                                    <pre>
                                                        <strong>{log.exception.type}</strong>
                                                        {log.exception.code && ` [${log.exception.code}]`}
                                                        {'\n'}
                                                        {log.exception.message}
                                                    </pre>
                                                )}
                                                {log.details && <pre>{log.details}</pre>}
                                            </details>
                                        ) : (
                                            log.message
                                        )}
                                        {request.length > 0 && <small>{request.join(' · ')}</small>}
                                        <div className="log-links">
                                            {log.gameId && (
                                                <a href={'#games/' + encodeURIComponent(log.gameId)}>
                                                    {recordLabel(
                                                        log.gameId,
                                                        games.find((g) => g.id === log.gameId)?.name,
                                                    )}
                                                </a>
                                            )}
                                            {data.role !== 'viewer' && log.playerId && (
                                                <a href={'#players/' + encodeURIComponent(log.playerId)}>
                                                    {recordLabel(
                                                        log.playerId,
                                                        players.find((p) => p.id === log.playerId)?.name,
                                                    )}
                                                </a>
                                            )}
                                            {data.role !== 'viewer' && log.sessionId && (
                                                <a href={sessionHistory(log.sessionId, log)}>{log.sessionId}</a>
                                            )}
                                        </div>
                                    </td>
                                    <td className="mono">
                                        {traceId ? (
                                            log.traceId
                                        ) : (
                                            <button
                                                title="Show this trace across all services"
                                                onClick={() => setTraceId(log.traceId)}
                                            >
                                                {log.traceId}
                                            </button>
                                        )}
                                        {log.spanId && <small>Span {log.spanId}</small>}
                                        {log.parentSpanId && <small>Parent span {log.parentSpanId}</small>}
                                        {log.generationIds.map((id) => (
                                            <small key={id}>
                                                <a href={'#traces/' + encodeURIComponent(id)}>
                                                    {log.generationIds.length === 1
                                                        ? 'View generation'
                                                        : 'Generation ' + id}
                                                </a>
                                            </small>
                                        ))}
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
    const [archive, setArchive] = useState<Pick<Snapshot, 'audit' | 'auditCursor'>>()
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState('')
    const { audit, auditCursor } = archive ?? data
    async function older() {
        if (!auditCursor || loading || data.role === 'viewer') return
        setLoading(true)
        setError('')
        try {
            const response = await fetch('/api/ops/audit?before=' + auditCursor, {
                cache: 'no-store',
                signal: AbortSignal.timeout(10000),
            })
            if (response.status === 401 || response.status === 403)
                return window.dispatchEvent(new Event('ops-session-expired'))
            if (!response.ok) throw Error()
            const page: Pick<Snapshot, 'audit' | 'auditCursor' | 'actor' | 'role' | 'environment'> =
                await response.json()
            if (page.actor !== data.actor || page.role !== data.role || page.environment !== data.environment)
                return window.dispatchEvent(new Event('ops-session-expired'))
            setArchive({ auditCursor: page.auditCursor, audit: [...audit, ...page.audit].sort((a, b) => b.at - a.at) })
        } catch {
            setError('Could not load earlier records. Try again.')
        } finally {
            setLoading(false)
        }
    }
    const rows = audit.filter(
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
                <Filter label="Actions" value={action} set={setAction} options={audit.map((entry) => entry.action)} />
                <Filter label="Outcomes" value={outcome} set={setOutcome} options={['Success', 'Failure']} />
            </div>
            {(auditCursor || archive || error) && (
                <div className="panel-head">
                    <span className="muted">
                        {rows.length} matches in {audit.length} loaded records
                    </span>
                    {error && <span role="alert">{error}</span>}
                    {auditCursor && (
                        <button disabled={loading} onClick={older}>
                            {loading ? 'Loading…' : archive ? 'Load earlier records' : 'Pause and load earlier records'}
                        </button>
                    )}
                    {archive && (
                        <button
                            disabled={loading}
                            onClick={() => {
                                setArchive(undefined)
                                setError('')
                            }}
                        >
                            Resume latest
                        </button>
                    )}
                </div>
            )}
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
                                            <a
                                                href={
                                                    '#' + entry.targetType + 's/' + encodeURIComponent(entry.targetId)
                                                }
                                            >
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
