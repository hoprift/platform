import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { gateway, type Authenticate } from './gateway.ts'
import type { Store } from './store.ts'

const types = new Map([
    ['.css', 'text/css; charset=utf-8'],
    ['.js', 'text/javascript; charset=utf-8'],
    ['.svg', 'image/svg+xml'],
    ['.woff2', 'font/woff2'],
])

// Serve only this build's public assets. Never resolve a request path against the filesystem.
export function consoleServer(
    dist: string,
    store: Store,
    origin: string,
    identify: Authenticate,
    ingestToken: string,
    policyToken: string,
) {
    const api = gateway(store, origin, identify, ingestToken, Date.now, policyToken)
    const assets = new Map<string, { type: string; body: Buffer }>()
    assets.set('/', { type: 'text/html; charset=utf-8', body: readFileSync(join(dist, 'index.html')) })
    for (const asset of readdirSync(join(dist, 'assets'), { withFileTypes: true })) {
        const type = types.get(extname(asset.name))
        if (type && asset.isFile())
            assets.set('/assets/' + asset.name, { type, body: readFileSync(join(dist, 'assets', asset.name)) })
    }
    const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, (req, res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader(
            'Content-Security-Policy',
            "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:",
        )
        res.setHeader('Cache-Control', 'no-store')
        const raw = req.url ?? ''
        if (/^\/api\/ops(?:[/?]|$)/.test(raw)) {
            const tail = raw.slice('/api/ops'.length)
            if (tail.startsWith('//') || tail.includes('\\')) return res.writeHead(400).end()
            req.url = tail.startsWith('/') ? tail : '/' + tail
            void api(req, res)
            return
        }
        const file = assets.get(raw.split('?')[0])
        if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) return res.writeHead(404).end()
        res.setHeader('Content-Type', file.type)
        if (raw.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.end(req.method === 'HEAD' ? undefined : file.body)
    })
    store.expire()
    const cleanup = setInterval(() => {
        try {
            store.expire()
        } catch {
            console.error('Ops retention task failed.')
        }
    }, 3_600_000).unref()
    server.on('close', () => clearInterval(cleanup))
    return server
}
