import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Bell, ChevronRight, Settings2, TriangleAlert, X } from 'lucide-react'
import type { Snapshot } from '../contracts.ts'
import { serverAlerts, validRules, type AlertRules } from '../alerts.ts'
import './alerts.css'

function RuleEditor({ rules, close, saved }: { rules: AlertRules; close: () => void; saved: () => Promise<void> }) {
    const dialog = useRef<HTMLDialogElement>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [reason, setReason] = useState('')
    useEffect(() => dialog.current?.showModal(), [])

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (busy || !reason.trim()) return
        const values = new FormData(event.currentTarget)
        const rules: AlertRules = {
            outage: values.has('outage'),
            performance: values.has('performance'),
            abnormalActivity: values.has('abnormalActivity'),
            pingMs: Number(values.get('pingMs')),
            disconnects: Number(values.get('disconnects')),
        }
        if (!validRules(rules)) return setError('Use positive whole numbers for both thresholds.')
        setError('')
        setBusy(true)
        try {
            const response = await fetch('/api/ops/alerts', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ rules, reason: reason.trim() }),
                signal: AbortSignal.timeout(10000),
            })
            if (!response.ok) {
                const problem = await response.json().catch(() => null)
                setError(problem?.error || 'Could not save alert rules.')
                return
            }
            await saved()
            dialog.current?.close()
        } catch {
            setError('Could not confirm the change. Check the audit log before trying again.')
        } finally {
            setBusy(false)
        }
    }

    return (
        <dialog ref={dialog} onClose={close} className="panel alert-editor" aria-labelledby="alert-title">
            <div className="panel-head">
                <h2 id="alert-title">Configure alerts</h2>
                <button className="icon-btn" onClick={() => dialog.current?.close()} aria-label="Close alert settings">
                    <X />
                </button>
            </div>
            <form onSubmit={save}>
                <p className="muted">These rules apply to server alerts for all operators.</p>
                <fieldset disabled={busy}>
                    <label>
                        <input type="checkbox" name="outage" defaultChecked={rules.outage} />
                        Outages
                    </label>
                    <p className="muted">When a server goes offline.</p>
                </fieldset>
                <fieldset disabled={busy}>
                    <label>
                        <input type="checkbox" name="performance" defaultChecked={rules.performance} />
                        Performance degradation
                    </label>
                    <p className="muted">When a server is degraded or ping reaches the threshold.</p>
                    <label>
                        Ping threshold (ms)
                        <input type="number" name="pingMs" min="1" required defaultValue={rules.pingMs} />
                    </label>
                </fieldset>
                <fieldset disabled={busy}>
                    <label>
                        <input type="checkbox" name="abnormalActivity" defaultChecked={rules.abnormalActivity} />
                        Abnormal activity
                    </label>
                    <p className="muted">When the latest server reading reaches this many disconnects.</p>
                    <label>
                        Disconnect threshold
                        <input type="number" name="disconnects" min="1" required defaultValue={rules.disconnects} />
                    </label>
                </fieldset>
                <label>
                    Reason
                    <input
                        required
                        maxLength={300}
                        disabled={busy}
                        placeholder="Explain the change for the audit log"
                        value={reason}
                        onChange={(event) => setReason(event.target.value)}
                    />
                </label>
                {error && (
                    <p className="error" role="alert">
                        {error}
                    </p>
                )}
                <button className="primary" disabled={busy || !reason.trim()}>
                    {busy ? 'Saving…' : 'Save alert rules'}
                </button>
            </form>
        </dialog>
    )
}

export function Alerts({
    data,
    onSelect,
    refresh,
}: {
    data: Snapshot
    onSelect: () => void
    refresh: () => Promise<void>
}) {
    const [editing, setEditing] = useState(false)
    const popover = useRef<HTMLDivElement>(null)
    const alerts = serverAlerts(data.servers, data.alertRules)
    return (
        <div className="alerts">
            <button popoverTarget="alerts" className="icon-btn" aria-label={'Server alerts (' + alerts.length + ')'}>
                <Bell />
                {alerts.length > 0 && <i />}
            </button>
            <div ref={popover} popover="auto" id="alerts" className="panel">
                <div className="panel-head">
                    <h2>Server alerts</h2>
                    {data.role === 'admin' && (
                        <button
                            onClick={() => {
                                popover.current?.hidePopover()
                                setEditing(true)
                            }}
                        >
                            <Settings2 size={16} /> Configure alerts
                        </button>
                    )}
                </div>
                {alerts.map(({ server, outage, degraded, highPing, abnormal }) => (
                    <a
                        key={server.id}
                        href={'#servers/' + server.id}
                        onClick={() => {
                            popover.current?.hidePopover()
                            onSelect()
                        }}
                    >
                        <TriangleAlert size={18} />
                        <span>
                            {server.id}
                            {outage
                                ? ' is offline'
                                : degraded
                                  ? ' is degraded'
                                  : highPing
                                    ? ' has high ping'
                                    : ' has unusual activity'}
                            <small>
                                {server.region}
                                {(degraded || highPing) &&
                                    server.pingMs !== undefined &&
                                    ' · ' + server.pingMs + ' ms ping'}
                                {abnormal &&
                                    ' · ' +
                                        server.disconnects +
                                        (server.disconnects === 1 ? ' disconnect' : ' disconnects')}
                            </small>
                        </span>
                        <ChevronRight size={16} />
                    </a>
                ))}
                {!alerts.length && (
                    <p className="empty">{data.servers.length ? 'No active alerts.' : 'No server readings yet.'}</p>
                )}
            </div>
            {editing && data.role === 'admin' && (
                <RuleEditor rules={data.alertRules} close={() => setEditing(false)} saved={refresh} />
            )}
        </div>
    )
}
