import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Snapshot } from '../contracts.ts'

type LogWindow = Pick<Snapshot, 'actor' | 'role' | 'environment' | 'logs' | 'logCursor'>

// Each read must recheck access and return only logs visible to that operator.
// Sending the complete current window lets a reconnect recover missed changes.
export function streamLogs(req: IncomingMessage, res: ServerResponse, read: () => Promise<LogWindow | null>) {
    let identity: string | undefined
    let previous: string | undefined
    let next: NodeJS.Timeout | undefined
    let lastWrite = 0
    const deadline = setTimeout(() => {
        if (res.writableNeedDrain) res.destroy()
        else res.end()
    }, 60_000)
    function cleanup() {
        clearTimeout(deadline)
        clearTimeout(next)
    }
    res.once('close', cleanup)
    res.once('error', cleanup)
    req.once('aborted', cleanup)

    async function send() {
        try {
            const now = Date.now()
            const current = await read()
            if (res.destroyed || res.writableEnded) return
            const key = current ? JSON.stringify([current.actor, current.role, current.environment]) : undefined
            if (!current || (identity !== undefined && key !== identity)) {
                if (res.headersSent) res.end('event: expired\ndata: {}\n\n')
                else res.writeHead(401).end()
                return
            }
            const { actor, role, environment, logs, logCursor } = current
            if (!res.headersSent) {
                identity = key
                res.writeHead(200, {
                    'Content-Type': 'text/event-stream; charset=utf-8',
                    'Cache-Control': 'no-store, no-transform',
                    'X-Accel-Buffering': 'no',
                })
                res.write('retry: 2000\n\n')
            }
            if (!res.writableNeedDrain) {
                const payload = JSON.stringify({ actor, role, environment, logs, logCursor })
                if (payload !== previous) {
                    res.write(`id: ${now}\ndata: ${payload}\n\n`)
                    previous = payload
                    lastWrite = now
                } else if (now - lastWrite >= 15_000) {
                    res.write(': keep-alive\n\n')
                    lastWrite = now
                }
            }
            next = setTimeout(send, 1000)
        } catch {
            if (!res.headersSent) res.statusCode = 503
            res.end()
        }
    }
    return send()
}
