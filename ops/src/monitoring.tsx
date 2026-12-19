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
import './monitoring.css'

const metrics = [
    { key: 'players', title: 'Players online', Icon: Users, color: '#3564f5', unit: '' },
    { key: 'matches', title: 'Active matches', Icon: Gamepad2, color: '#8656dd', unit: '' },
    { key: 'latencyMs', title: 'API latency', Icon: Activity, color: '#009f85', unit: 'ms' },
    { key: 'errorPct', title: 'Error rate', Icon: CircleAlert, color: '#ea7a30', unit: '%' },
] as const

// Bucket points to the chart width while always retaining the latest reading.
function series(history: Sample[], count: number) {
    if (history.length <= count) return history
    return Array.from({ length: count }, (_, i) => history[Math.round((i * (history.length - 1)) / (count - 1))])
}

function Line({ values, min, max, color }: { values: number[]; min: number; max: number; color: string }) {
    const id = useId()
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
                const current = values.at(-1)!
                const change = values[0] ? (current / values[0] - 1) * 100 : 0
                const better = unit ? change < 0 : change > 0
                return (
                    <section className="panel indicator" key={key}>
                        <h2>
                            <span style={{ color }}>
                                <Icon size={18} />
                            </span>
                            {title}
                        </h2>
                        <strong>
                            {number(current)}
                            {unit === 'ms' ? ' ms' : unit}
                        </strong>
                        <div
                            className={'trend ' + (change === 0 ? '' : better ? 'up' : 'down')}
                            title={'From ' + number(values[0]) + unit + ' at the start of the selected period'}
                        >
                            {change !== 0 && (change > 0 ? <ArrowUpRight /> : <ArrowDownRight />)}
                            {Math.abs(change).toFixed(1)}%
                        </div>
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
    const [key, setKey] = useState<'players' | 'matches' | 'requestsPerSec'>('players')
    const [cursor, setCursor] = useState<number>()
    const entries = series(history, 74)
    const values = entries.map((entry) => entry[key])
    const step = Math.max(100, 10 ** (Math.floor(Math.log10(Math.max(...values, 1))) - 1))
    const max = Math.ceil(Math.max(...values, 1) / (4 * step)) * 4 * step
    const index = cursor === undefined ? undefined : Math.round(cursor * (entries.length - 1))
    const labels = Array.from({ length: 7 }, (_, i) => entries[Math.round((i * (entries.length - 1)) / 6)])
    return (
        <section className="panel activity">
            <div className="panel-head">
                <h2>Platform activity</h2>
                <select
                    aria-label="Activity metric"
                    value={key}
                    onChange={(event) => setKey(event.target.value as typeof key)}
                >
                    <option value="players">Players online</option>
                    <option value="matches">Active matches</option>
                    <option value="requestsPerSec">Requests / sec</option>
                </select>
            </div>
            <div
                className="chart"
                role="img"
                aria-label={key + ' from ' + values[0] + ' to ' + values.at(-1)}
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
                <Line
                    values={values}
                    min={0}
                    max={max}
                    color={key === 'matches' ? metrics[1].color : metrics[0].color}
                />
                <div className="time-axis">
                    {labels.map((entry, i) => (
                        <span key={i}>{i === 6 ? 'Now' : time(entry.at).slice(0, 5)}</span>
                    ))}
                </div>
                {index !== undefined && (
                    <div className="cursor-line" style={{ left: (index / (entries.length - 1)) * 100 + '%' }}>
                        <span style={{ top: (1 - values[index] / max) * 100 + '%' }} />
                        <div style={index > entries.length / 2 ? { right: 8 } : { left: 8 }}>
                            {time(entries[index].at)}
                            <b>{number(values[index])}</b>
                        </div>
                    </div>
                )}
            </div>
        </section>
    )
}

const health = {
    healthy: { title: 'Healthy', tone: 'green', color: '#15b68d' },
    degraded: { title: 'Degraded', tone: 'amber', color: '#f5ae3b' },
    offline: { title: 'Offline', tone: 'red', color: '#ec6062' },
} as const

function ServerHealth({ servers }: { servers: Server[] }) {
    const counts = (Object.keys(health) as Server['status'][]).map((status) => ({
        ...health[status],
        count: servers.filter((server) => server.status === status).length,
    }))
    const [healthy, degraded, offline] = counts
    const total = servers.length || 1
    const healthyEnd = (healthy.count / total) * 100
    const degradedEnd = ((healthy.count + degraded.count) / total) * 100
    const ring = servers.length
        ? `conic-gradient(${healthy.color} 0 ${healthyEnd}%, ${degraded.color} 0 ${degradedEnd}%, ${offline.color} 0)`
        : 'var(--line)'
    return (
        <section className="panel health">
            <div className="panel-head">
                <h2>Server health</h2>
                <a href="#servers" aria-label="View servers">
                    <ArrowRight size={18} />
                </a>
            </div>
            <div className="health-body">
                <div className="ring" style={{ background: ring }}>
                    <div>
                        <strong>{servers.length}</strong>Servers
                    </div>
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
                            const state =
                                !hosts.length || hosts.every((s) => s.status === 'offline')
                                    ? health.offline
                                    : hosts.every((s) => s.status === 'healthy')
                                      ? health.healthy
                                      : health.degraded
                            return (
                                <tr key={game.id}>
                                    <td>
                                        <a href={'#games/' + game.id}>
                                            <GameIcon id={game.id} />
                                            {game.name}
                                        </a>
                                    </td>
                                    <td>
                                        <Badge tone={state.tone}>{state.title}</Badge>
                                    </td>
                                    <td>{number(hosts.reduce((sum, s) => sum + s.players, 0))}</td>
                                    <td>{number(hosts.reduce((sum, s) => sum + s.matches, 0))}</td>
                                    <td>{hosts.length}</td>
                                    <td>
                                        <code>{game.deployments[0]?.version ?? '—'}</code>
                                    </td>
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
        </section>
    )
}

export function Overview({ data, refresh, live }: { data: Snapshot; refresh: () => Promise<void>; live: boolean }) {
    const [hours, setHours] = useState(24)
    const history = data.history.filter((s) => s.at >= data.now - hours * 3_600_000)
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
                        <select
                            aria-label="Time range"
                            value={hours}
                            onChange={(e) => setHours(Number(e.target.value))}
                        >
                            <option value="1">Last hour</option>
                            <option value="6">Last 6 hours</option>
                            <option value="24">Last 24 hours</option>
                        </select>
                    </label>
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

function uptime(seconds: number) {
    const hours = Math.floor(seconds / 3600)
    return (
        (hours > 23 ? Math.floor(hours / 24) + 'd ' : '') + (hours % 24) + 'h ' + (Math.floor(seconds / 60) % 60) + 'm'
    )
}

const serverMetrics = {
    Traffic: {
        Players: (s: Server) => number(s.players),
        Sessions: (s: Server) => number(s.sessions),
        Matches: (s: Server) => number(s.matches),
        Ping: (s: Server) => s.pingMs + ' ms',
    },
    Resources: {
        CPU: (s: Server) => s.cpu + '%',
        Memory: (s: Server) => s.memory + '%',
        Network: (s: Server) => s.networkMbps + ' Mbps',
    },
    Gameplay: {
        FPS: (s: Server) => number(s.fps),
        'Tick rate': (s: Server) => s.tickRate + ' Hz',
        'Packet loss': (s: Server) => s.lossPct + '%',
        Disconnects: (s: Server) => number(s.disconnects),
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
    const sample = data.history.at(-1)!
    return (
        <>
            <div className="metrics server-totals">
                <section className="panel padded">
                    Active sessions<strong>{number(data.servers.reduce((sum, s) => sum + s.sessions, 0))}</strong>
                </section>
                <section className="panel padded">
                    Requests / sec<strong>{number(sample.requestsPerSec)}</strong>
                </section>
                <section className="panel padded">
                    API latency<strong>{sample.latencyMs} ms</strong>
                </section>
                <section className="panel padded">
                    Database latency<strong>{sample.dbMs} ms</strong>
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
                                        <a href={'#games/' + s.gameId}>{s.id}</a>
                                        <small>{s.region}</small>
                                    </td>
                                    <td>
                                        <Badge tone={health[s.status].tone}>{health[s.status].title}</Badge>
                                    </td>
                                    <td>{uptime(s.uptimeSeconds)}</td>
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
