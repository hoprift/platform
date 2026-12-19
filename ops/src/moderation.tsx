import { useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, ChevronRight } from 'lucide-react'
import type { Action, Game, ModerationRequest, Player, Report, Snapshot, Target } from '../contracts.ts'
import { allowedActions, staleTargetMessage } from '../actions.ts'
import { Badge, GameIcon, Avatar, number, dateTime, TextSearch } from './ui.tsx'
import { deploymentHistory } from './deployments.ts'
import './moderation.css'

type Subject = Player | Game
type Props = {
    page: 'players' | 'games' | 'reports'
    id?: string
    publishedOnly: boolean
    data: Snapshot
    submit: (request: ModerationRequest) => Promise<void>
}

const labels: Record<Action, string> = {
    warn: 'Issue warning',
    suspend: 'Suspend for 24 hours',
    ban: 'Ban permanently',
    'restrict-creation': 'Restrict game creation',
    'restrict-publishing': 'Restrict publishing',
    'restore-creation': 'Restore game creation',
    'restore-publishing': 'Restore publishing',
    'restore-account': 'Lift suspension or ban only',
    note: 'Add internal note',
    disable: 'Disable game',
    unpublish: 'Unpublish game',
    remove: 'Remove game',
    restore: 'Restore',
    dismiss: 'Dismiss report',
}

function kind(target: Subject): Target {
    return 'plan' in target ? 'player' : 'game'
}

function ActionForm({
    data,
    target,
    report,
    submit,
}: Pick<Props, 'data' | 'submit'> & {
    target: Subject
    report?: Report
}) {
    const [reason, setReason] = useState('')
    const [selection, setSelection] = useState<Pick<ModerationRequest, 'action' | 'targetRevision'>>()
    const [busy, setBusy] = useState(false)
    const [feedback, setFeedback] = useState('')
    const [error, setError] = useState('')
    const actions = allowedActions(data.role, target)
    if (report?.status === 'open' && data.role !== 'viewer') actions.push('dismiss')
    // A poll can replace one sanction with another that also allows Restore.
    const stale = selection && selection.targetRevision !== target.revision
    const action = stale ? undefined : selection?.action
    const valid = action && actions.includes(action) && reason.trim()
    async function apply(event: FormEvent) {
        event.preventDefault()
        if (!selection || !valid || busy) return
        setBusy(true)
        setError('')
        setFeedback('')
        try {
            await submit({
                targetType: kind(target),
                targetId: target.id,
                ...selection,
                reason: reason.trim(),
                reportId: report?.id,
            })
            setReason('')
            setSelection(undefined)
            setFeedback(report ? 'Report resolved.' : 'Action recorded in moderation history.')
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Action failed.')
        } finally {
            setBusy(false)
        }
    }
    if (report?.status === 'resolved' || !actions.length)
        return feedback ? (
            <p className="resolved-feedback" role="status">
                {feedback}
            </p>
        ) : null
    return (
        <form
            className="panel padded action-form"
            onSubmit={apply}
            onChange={() => {
                setError('')
                setFeedback('')
            }}
        >
            <h2>{report ? 'Review report' : 'Moderation'}</h2>
            <label>
                Action
                <select
                    required
                    disabled={busy}
                    value={action && actions.includes(action) ? action : ''}
                    onChange={(event) => {
                        const value = event.target.value as Action | ''
                        setSelection(value ? { action: value, targetRevision: target.revision } : undefined)
                    }}
                >
                    <option value="">Select an action</option>
                    {actions.map((value) => (
                        <option key={value} value={value}>
                            {value === 'restore' && kind(target) === 'player' ? 'Restore all access' : labels[value]}
                        </option>
                    ))}
                </select>
            </label>
            {action === 'restore' && kind(target) === 'player' && (
                <p>This clears all account and capability restrictions.</p>
            )}
            <label>
                Reason
                <textarea
                    required
                    maxLength={300}
                    rows={3}
                    disabled={busy}
                    value={reason}
                    placeholder="Record your decision without personal details"
                    onChange={(event) => setReason(event.target.value)}
                />
            </label>
            <button className="primary" disabled={!valid || busy}>
                {report ? 'Apply and resolve' : 'Apply action'}
            </button>
            {(stale || error) && (
                <p className="error" role="alert">
                    {stale ? staleTargetMessage : error}
                </p>
            )}
            {feedback && <p role="status">{feedback}</p>}
        </form>
    )
}

function Status({ value }: { value: Subject['status'] | Report['status'] }) {
    const tone = {
        active: 'green',
        suspended: 'amber',
        banned: 'red',
        draft: 'gray',
        published: 'green',
        unpublished: 'gray',
        disabled: 'amber',
        removed: 'red',
        open: 'amber',
        resolved: 'green',
    } as const
    return <Badge tone={tone[value]}>{value[0].toUpperCase() + value.slice(1)}</Badge>
}

function SubjectLink({ target }: { target: Subject }) {
    return (
        <a className="ops-subject" href={'#' + kind(target) + 's/' + encodeURIComponent(target.id)}>
            {'plan' in target ? <Avatar name={target.name} /> : <GameIcon id={target.id} />}
            <span>
                {target.name}
                <small className="muted mono">{target.id}</small>
            </span>
        </a>
    )
}

function creator(data: Snapshot, game: Game) {
    if (!game.creatorId) return 'Hoprift'
    const player = data.players.find((p) => p.id === game.creatorId)
    return player ? <a href={'#players/' + player.id}>{player.name}</a> : 'Community'
}

function reportSubject(data: Snapshot, report: Report) {
    return data[report.targetType === 'player' ? 'players' : 'games'].find((item) => item.id === report.targetId)
}

function Directory({ page, publishedOnly, data }: Omit<Props, 'submit' | 'id'>) {
    const [query, setQuery] = useState('')
    const [source, setSource] = useState('')
    const [targetType, setTargetType] = useState('')
    const [order, setOrder] = useState('newest')
    const [status, setStatus] = useState(publishedOnly ? 'published' : page === 'reports' ? 'open' : '')
    const statuses = new Set<string>(data[page].map((item) => item.status))
    // Retain the active filter when a live update removes its last match.
    if (status) statuses.add(status)
    const fields = {
        games: ['Game', 'Status', 'Creator', 'Live players', 'Plays', 'Created'],
        players: ['Player', 'Status', 'Plan', 'Balance', 'Registered', 'Last active'],
        reports: ['Report', 'Status', 'Target', 'Submitted'],
    }
    const canSearchEmail = data.role === 'admin'
    const term = query.trim().toLowerCase()
    const rows = data[page].filter((item) => {
        if (status && item.status !== status) return false
        if ('targetType' in item && targetType && item.targetType !== targetType) return false
        if ('deployments' in item && source && (source === 'community') !== !!item.creatorId) return false
        const searchable =
            'targetId' in item
                ? [item.id, item.targetId, item.reason, reportSubject(data, item)?.name]
                : [item.id, item.name, canSearchEmail && 'email' in item ? item.email : undefined]
        return searchable.join(' ').toLowerCase().includes(term)
    })
    if (page === 'reports') {
        rows.sort((a, b) => ('at' in a && 'at' in b ? (order === 'newest' ? b.at - a.at : a.at - b.at) : 0))
    }
    return (
        <section className="panel">
            <div className="toolbar padded">
                <TextSearch
                    label={'Search ' + page}
                    value={query}
                    set={setQuery}
                    placeholder={
                        page === 'players'
                            ? canSearchEmail
                                ? 'Search by username, ID or email'
                                : 'Search by username or ID'
                            : page === 'reports'
                              ? 'Search reports or targets'
                              : 'Search by game name or ID'
                    }
                />
                {page === 'games' && (
                    <select aria-label="Game source" value={source} onChange={(event) => setSource(event.target.value)}>
                        <option value="">All creators</option>
                        <option value="hoprift">Hoprift</option>
                        <option value="community">Community</option>
                    </select>
                )}
                {page === 'reports' && (
                    <>
                        <select
                            aria-label="Report target"
                            value={targetType}
                            onChange={(event) => setTargetType(event.target.value)}
                        >
                            <option value="">All targets</option>
                            <option value="player">Players</option>
                            <option value="game">Games</option>
                        </select>
                        <select
                            aria-label="Report order"
                            value={order}
                            onChange={(event) => setOrder(event.target.value)}
                        >
                            <option value="newest">Newest first</option>
                            <option value="oldest">Oldest first</option>
                        </select>
                    </>
                )}
                <select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
                    <option value="">All statuses</option>
                    {[...statuses].map((value) => (
                        <option key={value} value={value}>
                            {value[0].toUpperCase() + value.slice(1)}
                        </option>
                    ))}
                </select>
            </div>
            <div className="table-wrap">
                <table>
                    <thead>
                        <tr>
                            {fields[page].map((label) => (
                                <th key={label}>{label}</th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((item) => {
                            if ('targetId' in item) {
                                const target = reportSubject(data, item)
                                return (
                                    <tr key={item.id}>
                                        <td>
                                            <a href={'#reports/' + item.id}>{item.reason}</a>
                                        </td>
                                        <td>
                                            <Status value={item.status} />
                                        </td>
                                        <td>{target ? <SubjectLink target={target} /> : item.targetId}</td>
                                        <td>{dateTime(item.at)}</td>
                                    </tr>
                                )
                            }
                            return (
                                <tr key={item.id}>
                                    <td>
                                        <SubjectLink target={item} />
                                    </td>
                                    <td>
                                        <Status value={item.status} />
                                    </td>
                                    {'plan' in item ? (
                                        <>
                                            <td>{item.plan}</td>
                                            <td>{number(item.balance)}</td>
                                            <td>{dateTime(item.registeredAt)}</td>
                                            <td>{dateTime(item.lastActive)}</td>
                                        </>
                                    ) : (
                                        <>
                                            <td>{creator(data, item)}</td>
                                            <td>
                                                {number(
                                                    data.servers
                                                        .filter((s) => s.gameId === item.id && s.status !== 'offline')
                                                        .reduce((n, s) => n + s.players, 0),
                                                )}
                                            </td>
                                            <td>{item.plays === undefined ? '—' : number(item.plays)}</td>
                                            <td>{item.createdAt === undefined ? '—' : dateTime(item.createdAt)}</td>
                                        </>
                                    )}
                                </tr>
                            )
                        })}
                    </tbody>
                </table>
            </div>
            {!rows.length && <div className="empty">No {page} match these filters.</div>}
        </section>
    )
}

function Records({ title, fields, rows }: { title: string; fields: string[]; rows: ReactNode[][] }) {
    return (
        <section className="panel">
            <div className="panel-head">
                <h2>{title}</h2>
            </div>
            {rows.length ? (
                <div className="table-wrap">
                    <table>
                        <thead>
                            <tr>
                                {fields.map((field) => (
                                    <th key={field}>{field}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, i) => (
                                <tr key={i}>
                                    {row.map((cell, j) => (
                                        <td key={fields[j]}>{cell}</td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <div className="empty">No records yet.</div>
            )}
        </section>
    )
}

const accountDateTime = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'short',
})

function Account({ data, player }: { data: Snapshot; player: Player }) {
    const consumed = player.consumed ?? player.transactions.reduce((total, tx) => total - Math.min(0, tx.amount), 0)
    const runs = data.generations.filter((run) => run.playerId === player.id)
    const aiTokens = runs.reduce(
        (total, run) => run.operations.reduce((sum, op) => sum + op.inputTokens + op.outputTokens, total),
        0,
    )
    const firstRun = runs.reduce((first, run) => Math.min(first, run.at), data.now)
    const friends = [...new Set(player.friends)]
    const profiles = new Map(data.players.map((p) => [p.id, p]))
    const games = data.games.filter((g) => g.creatorId === player.id)
    return (
        <dl className="subject-facts">
            {player.email && (
                <div>
                    <dt>Email</dt>
                    <dd>{player.email}</dd>
                </div>
            )}
            <div>
                <dt>Registered</dt>
                <dd>{accountDateTime.format(player.registeredAt)}</dd>
            </div>
            <div>
                <dt>Last active</dt>
                <dd>{accountDateTime.format(player.lastActive)}</dd>
            </div>
            <div>
                <dt>Subscription</dt>
                <dd>
                    {player.plan} · {player.subscription}
                </dd>
            </div>
            <div>
                <dt>Token balance</dt>
                <dd>{number(player.balance)}</dd>
            </div>
            <div>
                <dt>
                    {player.consumed === undefined
                        ? 'Tokens debited (listed transactions)'
                        : 'Tokens consumed (lifetime charges)'}
                </dt>
                <dd>{number(consumed)}</dd>
            </div>
            {data.role !== 'viewer' && (
                <div>
                    <dt>AI tokens (input + output)</dt>
                    <dd>
                        {runs.length
                            ? `${number(aiTokens)} across ${number(runs.length)} recorded ${runs.length === 1 ? 'generation' : 'generations'} since ${accountDateTime.format(firstRun)}`
                            : 'No recorded generations'}
                    </dd>
                </div>
            )}
            {player.status === 'suspended' && player.suspendedUntil !== undefined && (
                <div>
                    <dt>Suspended until</dt>
                    <dd>{accountDateTime.format(player.suspendedUntil)}</dd>
                </div>
            )}
            {!!player.restrictions.length && (
                <div>
                    <dt>Restrictions</dt>
                    <dd>{player.restrictions.join(', ')}</dd>
                </div>
            )}
            <div>
                <dt>
                    Friends
                    {player.friendCount && player.friendCount > friends.length
                        ? ` (first ${number(friends.length)} of ${number(player.friendCount)})`
                        : ''}
                </dt>
                <dd>
                    {friends.length
                        ? friends.map((id) => {
                              const profile = profiles.get(id)
                              return profile ? (
                                  <a key={id} href={'#players/' + id}>
                                      {profile.name}
                                  </a>
                              ) : (
                                  <span key={id}>{id}</span>
                              )
                          })
                        : 'None'}
                </dd>
            </div>
            <div>
                <dt>Created games</dt>
                <dd>
                    {games.length
                        ? games.map((g) => (
                              <a key={g.id} href={'#games/' + encodeURIComponent(g.id)}>
                                  {g.name}
                              </a>
                          ))
                        : 'None'}
                </dd>
            </div>
        </dl>
    )
}

function GameFacts({ data, game }: { data: Snapshot; game: Game }) {
    const servers = data.servers.filter((s) => s.gameId === game.id && s.status !== 'offline')
    const runs = data.generations.filter((run) => run.gameId === game.id)
    const tokens = runs.flatMap((run) => run.operations).reduce((sum, op) => sum + op.inputTokens + op.outputTokens, 0)
    return (
        <dl className="subject-facts">
            <div>
                <dt>Creator</dt>
                <dd>{creator(data, game)}</dd>
            </div>
            <div>
                <dt>Created</dt>
                <dd>{game.createdAt === undefined ? '—' : dateTime(game.createdAt)}</dd>
            </div>
            <div>
                <dt>Total plays</dt>
                <dd>{game.plays === undefined ? '—' : number(game.plays)}</dd>
            </div>
            <div>
                <dt>Average playtime</dt>
                <dd>{game.avgMinutes === undefined ? '—' : number(game.avgMinutes) + ' min'}</dd>
            </div>
            <div>
                <dt>Live players</dt>
                <dd>{number(servers.reduce((n, s) => n + s.players, 0))}</dd>
            </div>
            <div>
                <dt>Active matches</dt>
                <dd>{number(servers.reduce((n, s) => n + s.matches, 0))}</dd>
            </div>
            {data.role !== 'viewer' && (
                <>
                    <div>
                        <dt>Total AI tokens</dt>
                        <dd>{number(tokens)}</dd>
                    </div>
                    <div>
                        <dt>Tokens charged</dt>
                        <dd>{number(runs.reduce((sum, run) => sum + run.charged, 0))}</dd>
                    </div>
                </>
            )}
        </dl>
    )
}

function Activity({ target, data }: { target: Subject; data: Snapshot }) {
    if ('plan' in target)
        return (
            <>
                {data.role !== 'viewer' && (
                    <Records
                        title="Game creation activity"
                        fields={['Time', 'Game', 'Trace', 'Status', 'AI tokens', 'Tokens charged']}
                        rows={data.generations
                            .filter((run) => run.playerId === target.id)
                            .sort((a, b) => b.at - a.at)
                            .map((run) => [
                                accountDateTime.format(run.at),
                                data.games.find((game) => game.id === run.gameId)?.name ?? run.gameId,
                                <a href={'#traces/' + run.traceId}>{run.traceId}</a>,
                                run.status,
                                number(run.operations.reduce((sum, op) => sum + op.inputTokens + op.outputTokens, 0)),
                                number(run.charged),
                            ])}
                    />
                )}
                <Records
                    title={
                        'Token transactions' +
                        (target.transactionCount && target.transactionCount > target.transactions.length
                            ? ` (latest ${number(target.transactions.length)} of ${number(target.transactionCount)})`
                            : '')
                    }
                    fields={['Time', 'Description', 'Amount']}
                    rows={target.transactions
                        .toSorted((a, b) => b.at - a.at)
                        .map((tx) => [
                            accountDateTime.format(tx.at),
                            tx.description,
                            (tx.amount > 0 ? '+' : '') + number(tx.amount),
                        ])}
                />
                <Records
                    title={
                        'Match history' +
                        (target.matchCount && target.matchCount > target.matches.length
                            ? ` (latest ${number(target.matches.length)} of ${number(target.matchCount)})`
                            : '')
                    }
                    fields={['Time', 'Game', 'Result', 'Playtime']}
                    rows={target.matches
                        .toSorted((a, b) => b.at - a.at)
                        .map((match) => [
                            accountDateTime.format(match.at),
                            <a href={'#games/' + encodeURIComponent(match.gameId)}>
                                {data.games.find((g) => g.id === match.gameId)?.name ?? match.gameId}
                            </a>,
                            match.result,
                            match.minutes === null ? 'Unknown' : match.minutes + ' min',
                        ])}
                />
            </>
        )
    const traces = new Map<string, string>()
    if (target.versions && data.role !== 'viewer') {
        for (const run of data.generations) {
            if (run.gameId === target.id && run.status === 'success' && run.version)
                traces.set(run.version, run.traceId)
        }
    }
    return (
        <>
            <Records
                title="Live performance"
                fields={['Server', 'Players', 'FPS', 'Tick rate', 'Ping', 'Packet loss', 'Disconnects']}
                rows={data.servers
                    .filter((s) => s.gameId === target.id && s.status !== 'offline')
                    .map((s) => [
                        s.id,
                        number(s.players),
                        s.fps === undefined ? '—' : s.fps,
                        s.tickRate === undefined ? '—' : s.tickRate + ' Hz',
                        s.pingMs === undefined ? '—' : s.pingMs + ' ms',
                        s.lossPct === undefined ? '—' : s.lossPct + '%',
                        s.disconnects === undefined ? '—' : s.disconnects,
                    ])}
            />
            {target.versions && (
                <Records
                    title="Studio versions"
                    fields={['Version', 'Saved at']}
                    rows={target.versions
                        .toSorted((a, b) => b.at - a.at)
                        .map((save) => {
                            const trace = traces.get(save.version)
                            return [
                                trace ? (
                                    <a href={'#traces/' + encodeURIComponent(trace)}>{save.version}</a>
                                ) : (
                                    save.version
                                ),
                                dateTime(save.at),
                            ]
                        })}
                />
            )}
            <Records
                title="Deployment history"
                fields={['Version', 'Deployed at']}
                rows={deploymentHistory(target.deployments).map((deploy) => [deploy.version, dateTime(deploy.at)])}
            />
        </>
    )
}

export function Moderation({ page, id, publishedOnly, data, submit }: Props) {
    if (!id) return <Directory page={page} publishedOnly={publishedOnly} data={data} />
    const report = page === 'reports' ? data.reports.find((r) => r.id === id) : undefined
    const target =
        page === 'reports' ? report && reportSubject(data, report) : data[page].find((item) => item.id === id)
    const back = (
        <a className="subject-back" href={'#' + page}>
            <ArrowLeft size={16} /> All {page}
        </a>
    )
    if (!target)
        return (
            <>
                {back}
                <p className="empty">Record unavailable.</p>
            </>
        )
    const sameTarget = (item: { targetType: Target | 'console'; targetId: string }) =>
        item.targetType === kind(target) && item.targetId === target.id
    const history = data.audit.filter(sameTarget)
    const creationLink = data.role !== 'viewer' &&
        ('plan' in target || target.creatorId || data.generations.some((run) => run.gameId === target.id)) && (
            <a className="subject-back" href={'#history/' + encodeURIComponent(target.id) + '?group=Game'}>
                Creation history <ChevronRight size={16} />
            </a>
        )
    return (
        <>
            {back}
            <div className="subject-layout">
                <section className="panel padded subject-summary">
                    {report && (
                        <div className="report-evidence">
                            <div className="toolbar">
                                <h2>{report.reason}</h2>
                                <Status value={report.status} />
                            </div>
                            <p className="muted">
                                {report.id} · {dateTime(report.at)}
                            </p>
                            <p>
                                <strong>Evidence</strong> · {report.evidence}
                            </p>
                            <div className="toolbar">
                                {creationLink}
                                <a href={'#logs/' + encodeURIComponent(target.id)}>Search logs for {target.id}</a>
                            </div>
                        </div>
                    )}
                    <div className="toolbar">
                        <SubjectLink target={target} />
                        <Status value={target.status} />
                    </div>
                    {'plan' in target ? (
                        <Account player={target} data={data} />
                    ) : (
                        <GameFacts game={target} data={data} />
                    )}
                    {!report && creationLink}
                </section>
                <ActionForm key={page + id} data={data} target={target} submit={submit} report={report} />
            </div>
            {data.role !== 'viewer' && (
                <>
                    <Records
                        title="Moderation history"
                        fields={['Time', 'Action', 'Outcome', 'Before → After', 'Reason', 'Actor']}
                        rows={history.map((entry) => [
                            dateTime(entry.at),
                            entry.action,
                            <Badge tone={entry.success ? 'green' : 'red'}>
                                {entry.success ? 'Success' : 'Failure'}
                            </Badge>,
                            `${entry.before || '—'} → ${entry.after || '—'}`,
                            <span className="moderation-reason">{entry.reason}</span>,
                            entry.actor,
                        ])}
                    />
                    {!report && (
                        <Records
                            title="Reports"
                            fields={['Time', 'Reason', 'Status']}
                            rows={data.reports
                                .filter(sameTarget)
                                .map((r) => [
                                    dateTime(r.at),
                                    <a href={'#reports/' + r.id}>{r.reason}</a>,
                                    <Status value={r.status} />,
                                ])}
                        />
                    )}
                </>
            )}
            <Activity target={target} data={data} />
        </>
    )
}
