import { useEffect, useState } from 'react'
import type { Snapshot } from '../contracts.ts'

export function useLiveLogs(snapshot: Snapshot, live: boolean): Snapshot {
    const { actor, role, environment } = snapshot
    const [frame, setFrame] = useState<Pick<Snapshot, 'logs' | 'now' | 'logCursor'>>()
    useEffect(() => {
        if (!live || typeof EventSource === 'undefined') return
        const stream = new EventSource('/api/ops/stream')
        stream.onmessage = (event) => {
            const data = JSON.parse(event.data)
            if (data.actor !== actor || data.role !== role || data.environment !== environment) {
                stream.close()
                setFrame(undefined)
                return
            }
            setFrame({ logs: data.logs, logCursor: data.logCursor, now: Number(event.lastEventId) })
        }
        stream.addEventListener('expired', () => {
            stream.close()
            window.dispatchEvent(new Event('ops-session-expired'))
        })
        return () => stream.close()
    }, [actor, role, environment, live])

    // Polls keep the rest of the snapshot fresh and take over if SSE stalls.
    return live && frame && frame.now >= snapshot.now ? { ...snapshot, ...frame } : snapshot
}
