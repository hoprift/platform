import { useId, useState } from 'react'
import {
    Activity,
    ArrowDownRight,
    ArrowRight,
    ArrowUpRight,
    CircleAlert,
    Clock3,
    Gamepad2,
    RefreshCw,
    Users,
} from 'lucide-react'
import type { Sample, Server, Snapshot } from '../contracts.ts'
import { Badge, GameIcon, number, time, TextSearch } from './ui.tsx'
import { deploymentHistory } from './deployments.ts'
import './monitoring.css'

const metrics = [
    { key: 'players', title: 'Players online', Icon: Users, color: '#b893ff', unit: '' },
    { key: 'matches', title: 'Active matches', Icon: Gamepad2, color: '#65dcff', unit: '' },
    { key: 'latencyMs', title: 'API latency', Icon: Activity, color: '#89f4c4', unit: ' ms' },
    { key: 'errorPct', title: 'Error rate', Icon: CircleAlert, color: '#ffb670', unit: '%' },
] as const

const activityMetrics = [
    ...metrics,
    { key: 'requestsPerSec', title: 'Requests / sec', color: '#b893ff', unit: ' req/s' },
] as const

// Bucket points to the chart width while always retaining the latest reading.
function series(history: Sample[], count: number) {
    if (history.length <= count) return history
    return Array.from({ length: count }, (_, i) => history[Math.round((i * (history.length - 1)) / (count - 1))])
}

function Line({ values, min, max, color }: { values: number[]; min: number; max: number; color: string }) {
    const id = useId()
    if (values.length < 2) return null
    const points = values.map((value, i) => [
        (i * 100) / (values.length - 1),
        100 - (100 * (value - min)) / (max - min || 1),
    ])
    const path = points.reduce((path, [x, y], i) => {
        if (!i) return 'M0 ' + y
        const [prevX, prevY] = points[i - 1]
        const mid = (prevX + x) / 2
        return path + ' C' + mid + ' ' + prevY + ' ' + mid + ' ' + y + ' ' + x + ' ' + y
    }, '')
    return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="plot-line">
            <defs>
                <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={color} stopOpacity=".2" />
                    <stop offset="100%" stopColor={color} stopOpacity=".015" />
                </linearGradient>
            </defs>
            <path d={path + ' V100 H0 Z'} fill={'url(#' + id + ')'} />
            <path d={path} fill="none" stroke={color} vectorEffect="non-scaling-stroke" />
        </svg>
    )
}

function Indicators({ history }: { history: Sample[] }) {
    const entries = series(history, 24)
    return (
        <div className="metrics indicators">
            {metrics.map(({ key, title, Icon, color, unit }) => {
                const values = entries.map((s) => s[key])
                const current = values.at(-1)
                const change =
                    current === undefined || values.length < 2
                        ? undefined
                        : values[0]
                          ? (current / values[0] - 1) * 100
                          : current
                const better = change !== undefined && (unit ? change < 0 : change > 0)
                return (
                    <section className="panel indicator" key={key}>
                        <h2>
                            <span style={{ color }}>
                                <Icon size={18} />
                            </span>
                            {title}
                        </h2>
                        <strong>{reading(current, unit)}</strong>
                        {change !== undefined && (
                            <div
                                className={'trend ' + (change === 0 ? '' : better ? 'up' : 'down')}
                                title={'From ' + reading(values[0], unit) + ' at the start of the selected period'}
                            >
                                {change !== 0 && (change > 0 ? <ArrowUpRight /> : <ArrowDownRight />)}
                                {values[0]
                                    ? Math.abs(change).toFixed(1) + '%'
                                    : reading(change, unit === '%' ? ' pp' : unit)}
                            </div>
                        )}
                        <div className="spark">
                            <Line values={values} min={Math.min(...values)} max={Math.max(...values)} color={color} />
                        </div>
                    </section>
                )
            })}
        </div>
    )
}

function ActivityChart({ history }: { history: Sample[] }) {
    const [key, setKey] = useState<(typeof activityMetrics)[number]['key']>('players')
    const [cursor, setCursor] = useState<number>()
    const entries = series(history, 74)
    const values = entries.map((entry) => entry[key])
    const { color, unit } = activityMetrics.find((metric) => metric.key === key)!
    const peak = Math.max(...values, key === 'errorPct' ? 0.04 : 1)
    const step = 10 ** (Math.floor(Math.log10(peak)) - 1)
    const max = Math.ceil(peak / (4 * step)) * 4 * step
    const index = cursor === undefined ? undefined : Math.round(cursor * (entries.length - 1))
    const labelCount = Math.min(7, entries.length)
    const labels = Array.from(
        { length: labelCount },
        (_, i) => entries[Math.round((i * (entries.length - 1)) / (labelCount - 1 || 1))],
    )
    return (
        <section className="panel activity">
            <div className="panel-head">
                <div>
                    <h2>Platform activity</h2>
                    {values.length > 1 && <span className="muted">Latest · {reading(values.at(-1), unit)}</span>}
                </div>
                <select
                    aria-label="Activity metric"
                    value={key}
                    onChange={(event) => setKey(event.target.value as typeof key)}
                >
                    {activityMetrics.map((metric) => (
                        <option key={metric.key} value={metric.key}>
                            {metric.title}
                        </option>
                    ))}
                </select>
            </div>
            {entries.length < 2 ? (
                <p className="empty">
                    {entries.length
                        ? reading(values[0], unit) + ' at ' + time(entries[0].at) + ' · One reading'
                        : 'No readings in this period.'}
                </p>
            ) : (
                <div
                    className="chart"
                    role="img"
                    aria-label={key + ' from ' + reading(values[0], unit) + ' to ' + reading(values.at(-1), unit)}
                    onPointerMove={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect()
                        setCursor(Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)))
                    }}
                    onPointerLeave={() => setCursor(undefined)}
                >
                    {[0, 1, 2, 3, 4].map((i) => (
                        <div key={i} className="gridline" style={{ bottom: i * 25 + '%' }}>
                            <span>{number((max * i) / 4)}</span>
                        </div>
                    ))}
                    <Line values={values} min={0} max={max} color={color} />
                    <div className="time-axis">
                        {labels.map((entry, i) => (
                            <span key={i}>{time(entry.at).slice(0, 5)}</span>
                        ))}
                    </div>
                    {index !== undefined && (
                        <div className="cursor-line" style={{ left: (index / (entries.length - 1)) * 100 + '%' }}>
                            <span style={{ top: (1 - values[index] / max) * 100 + '%' }} />
                            <div style={index > entries.length / 2 ? { right: 8 } : { left: 8 }}>
                                {time(entries[index].at)}
                                <b>{reading(values[index], unit)}</b>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </section>
    )
}

const health = {
    healthy: { title: 'Healthy', tone: 'green', color: '#89f4c4' },
    degraded: { title: 'Degraded', tone: 'amber', color: '#ffcf74' },
    offline: { title: 'Offline', tone: 'red', color: '#ff8baa' },
} as const

function activeTraffic(servers: Server[]) {
    const active = servers.filter((server) => server.status !== 'offline')
    return {
        instances: active.length,
        sessions: active.reduce((sum, server) => sum + server.sessions, 0),
        matches: active.reduce((sum, server) => sum + server.matches, 0),
    }
}

function ServerHealth({ servers }: { servers: Server[] }) {
    const traffic = activeTraffic(servers)
    const counts = (Object.keys(health) as Server['status'][]).map((status) => ({
        ...health[status],
        count: servers.filter((server) => server.status === status).length,
    }))
    const [healthy, degraded, offline] = counts
    const total = servers.length
    const availability = total ? (traffic.instances / total) * 100 : null
    const ring = total
        ? `conic-gradient(${healthy.color} 0 ${(healthy.count / total) * 100}%, ${degraded.color} 0 ${availability}%, ${offline.color} 0)`
        : undefined
    return (
        <section className="panel health">
            <div className="panel-head">
                <div>
                    <h2>Server health</h2>
                    {total > 0 && <span className="muted">{number(traffic.sessions)} active sessions</span>}
                </div>
                <a href="#servers" aria-label="View servers">
                    <ArrowRight size={18} />
                </a>
            </div>
            {availability === null ? (
                <p className="empty">No server telemetry available.</p>
            ) : (
                <div className="health-body">
                    <div className="availability">
                        <div className="ring" style={{ background: ring }}>
                            <div>
                                <strong>{Number(availability.toFixed(1))}%</strong>
                                Available now
                            </div>
                        </div>
                        <span>
                            {number(traffic.instances)} of {number(total)} reachable
                        </span>
                    </div>
                    <div className="health-key">
                        {counts.map(({ title, color, count }) => (
                            <div key={title}>
                                <i style={{ backgroundColor: color }} />
                                {title}
                                <b>{count}</b>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </section>
    )
}

function DeployedGames({ data }: { data: Snapshot }) {
    const deployed = data.games.filter((g) => g.status === 'published')
    return (
        <section className="panel deployed">
            <div className="panel-head">
                <h2>
                    Deployed games <span>{deployed.length}</span>
                </h2>
                <a href="#games?status=published">
                    View all <ArrowRight size={15} />
                </a>
            </div>
            <div className="table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>Game</th>
                            <th>Source</th>
                            <th>Health</th>
                            <th>Players</th>
                            <th>Matches</th>
                            <th>Servers</th>
                            <th>Version</th>
                        </tr>
                    </thead>
                    <tbody>
                        {deployed.map((game) => {
                            const hosts = data.servers.filter((s) => s.gameId === game.id)
                            const active = hosts.filter((s) => s.status !== 'offline')
                            const state = !hosts.length
                                ? { title: 'No telemetry', tone: 'gray' as const }
                                : !active.length
                                  ? health.offline
                                  : hosts.every((s) => s.status === 'healthy')
                                    ? health.healthy
                                    : health.degraded
                            return (
                                <tr key={game.id}>
                                    <td>
                                        <a href={'#games/' + encodeURIComponent(game.id)}>
                                            <GameIcon id={game.id} />
                                            {game.name}
                                        </a>
                                    </td>
                                    <td>{game.creatorId ? 'Community' : 'Hoprift'}</td>
                                    <td>
                                        <Badge tone={state.tone}>{state.title}</Badge>
                                    </td>
                                    <td>{number(active.reduce((sum, s) => sum + s.players, 0))}</td>
                                    <td>{number(active.reduce((sum, s) => sum + s.matches, 0))}</td>
                                    <td>
                                        {active.length} / {hosts.length}
                                    </td>
                                    <td>
                                        <code>{deploymentHistory(game.deployments)[0]?.version ?? '—'}</code>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
                {!deployed.length && <p className="empty">No games are deployed.</p>}
            </div>
        </section>
    )
}

export function Overview({ data, refresh, live }: { data: Snapshot; refresh: () => Promise<void>; live: boolean }) {
    const [period, setPeriod] = useState('24')
    const [customMinutes, setCustomMinutes] = useState(30)
    const minutes = period === 'custom' ? customMinutes : Number(period) * 60
    const start = data.now - minutes * 60_000
    const history = data.history.filter((s) => s.at >= start && s.at <= data.now)
    const duration = [minutes >= 60 && Math.floor(minutes / 60) + 'h', minutes % 60 && (minutes % 60) + 'm']
        .filter(Boolean)
        .join(' ')
    return (
        <>
            <div className="overview-head">
                <div className="toolbar">
                    <h1>Platform overview</h1>
                    {live && <Badge tone="green">Live</Badge>}
                </div>
                <div className="toolbar">
                    <label className="range">
                        <Clock3 size={16} />
                        <select aria-label="Time range" value={period} onChange={(e) => setPeriod(e.target.value)}>
                            <option value="1">Last hour</option>
                            <option value="6">Last 6 hours</option>
                            <option value="24">Last 24 hours</option>
                            <option value="custom">Custom</option>
                        </select>
                    </label>
                    {period === 'custom' && (
                        <label className="custom-lookback">
                            Last {duration}
                            <input
                                aria-label="Lookback in minutes"
                                aria-valuetext={duration}
                                type="range"
                                min={5}
                                max={1440}
                                step={5}
                                value={customMinutes}
                                onChange={(event) => setCustomMinutes(event.target.valueAsNumber)}
                            />
                        </label>
                    )}
                    <button
                        aria-label="Refresh overview"
                        title={'Last updated ' + time(data.now)}
                        onClick={() => refresh()}
                    >
                        <RefreshCw size={16} />
                    </button>
                </div>
            </div>
            <Indicators history={history} />
            <div className="overview-charts">
                <ActivityChart history={history} />
                <ServerHealth servers={data.servers} />
            </div>
            <DeployedGames data={data} />
        </>
    )
}

function uptime({ status, uptimeSeconds: seconds }: Server) {
    if (status === 'offline' || !Number.isFinite(seconds) || seconds < 0) return '—'
    if (seconds < 60) return Math.floor(seconds) + 's'
    if (seconds < 3600) return Math.floor(seconds / 60) + 'm ' + Math.floor(seconds % 60) + 's'
    const hours = Math.floor(seconds / 3600)
    return (
        (hours > 23 ? Math.floor(hours / 24) + 'd ' : '') + (hours % 24) + 'h ' + (Math.floor(seconds / 60) % 60) + 'm'
    )
}

function reading(value: number | undefined, unit = '') {
    if (value === undefined || !Number.isFinite(value) || value < 0 || (unit === '%' && value > 100)) return '—'
    return (value > 0 && value < 0.01 ? '<0.01' : number(value)) + unit
}

function resource(server: Server, field: 'cpu' | 'memory' | 'networkMbps') {
    return server.status === 'offline' ? '—' : reading(server[field], field === 'networkMbps' ? ' Mbps' : '%')
}

const serverMetrics = {
    Traffic: {
        Players: (s: Server) => (s.status === 'offline' ? '—' : reading(s.players)),
        Sessions: (s: Server) => (s.status === 'offline' ? '—' : reading(s.sessions)),
        Matches: (s: Server) => (s.status === 'offline' ? '—' : reading(s.matches)),
        Ping: (s: Server) => (s.status === 'offline' ? '—' : reading(s.pingMs, ' ms')),
    },
    Resources: {
        CPU: (s: Server) => resource(s, 'cpu'),
        Memory: (s: Server) => resource(s, 'memory'),
        Network: (s: Server) => resource(s, 'networkMbps'),
    },
    Gameplay: {
        FPS: (s: Server) => (s.status === 'offline' ? '—' : reading(s.fps)),
        'Tick rate': (s: Server) => (s.status === 'offline' ? '—' : reading(s.tickRate, ' Hz')),
        Ping: (s: Server) => (s.status === 'offline' ? '—' : reading(s.pingMs, ' ms')),
        'Packet loss': (s: Server) => (s.status === 'offline' ? '—' : reading(s.lossPct, '%')),
        Disconnects: (s: Server) => (s.status === 'offline' ? '—' : reading(s.disconnects)),
    },
}

export function Servers({ data, id, live }: { data: Snapshot; id?: string; live: boolean }) {
    const [query, setQuery] = useState(id ?? '')
    const [status, setStatus] = useState('')
    const [group, setGroup] = useState<keyof typeof serverMetrics>('Traffic')
    const columns = Object.entries(serverMetrics[group])
    const rows = data.servers.filter(
        (s) =>
            (!status || status === s.status) &&
            [s.id, s.region, data.games.find((g) => g.id === s.gameId)?.name]
                .join(' ')
                .toLowerCase()
                .includes(query.toLowerCase().trim()),
    )
    const sample = data.history.at(-1)
    const traffic = activeTraffic(rows)
    return (
        <>
            <div className="metrics server-totals">
                <section className="panel padded">
                    Active sessions<strong>{number(activeTraffic(data.servers).sessions)}</strong>
                </section>
                <section className="panel padded">
                    Requests / sec<strong>{reading(sample?.requestsPerSec)}</strong>
                </section>
                <section className="panel padded">
                    API latency<strong>{reading(sample?.latencyMs, ' ms')}</strong>
                </section>
                <section className="panel padded">
                    Database latency<strong>{reading(sample?.dbMs, ' ms')}</strong>
                </section>
            </div>
            <section className="panel">
                <div className="toolbar padded">
                    <TextSearch
                        label="Search servers"
                        value={query}
                        set={setQuery}
                        placeholder="Server, region or game"
                    />
                    <select
                        aria-label="Server metrics"
                        value={group}
                        onChange={(event) => setGroup(event.target.value as typeof group)}
                    >
                        {Object.keys(serverMetrics).map((label) => (
                            <option key={label}>{label}</option>
                        ))}
                    </select>
                    <select aria-label="Server health" value={status} onChange={(e) => setStatus(e.target.value)}>
                        <option value="">All statuses</option>
                        {Object.entries(health).map(([key, value]) => (
                            <option value={key} key={key}>
                                {value.title}
                            </option>
                        ))}
                    </select>
                    <span className="muted">
                        {live && 'Live · '}
                        {time(data.now)}
                    </span>
                </div>
                <div className="traffic-summary" role="group" aria-label="Filtered server totals">
                    <span>
                        Active instances{' '}
                        <b>
                            {number(traffic.instances)} of {number(rows.length)}
                        </b>
                    </span>
                    <span>
                        Active matches <b>{number(traffic.matches)}</b>
                    </span>
                    <span>
                        Active sessions <b>{number(traffic.sessions)}</b>
                    </span>
                </div>
                <div className="table-wrap">
                    <table className="instances">
                        <thead>
                            <tr>
                                <th>Instance</th>
                                <th>Health</th>
                                <th>Uptime</th>
                                {columns.map(([label]) => (
                                    <th key={label}>{label}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((s) => (
                                <tr key={s.id}>
                                    <td>
                                        <a href={'#games/' + encodeURIComponent(s.gameId)}>{s.id}</a>
                                        <small>{s.region}</small>
                                    </td>
                                    <td>
                                        <Badge tone={health[s.status].tone}>{health[s.status].title}</Badge>
                                    </td>
                                    <td>{uptime(s)}</td>
                                    {columns.map(([label, render]) => (
                                        <td key={label}>{render(s)}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                {!rows.length && <p className="empty">No servers match these filters.</p>}
            </section>
        </>
    )
}
