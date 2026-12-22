import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import { origins } from './origins.config.ts'
import { defineConfig, transformWithOxc, type Plugin, type ViteDevServer, type Connect } from 'vite'

// Games load this as a classic script and rely on document.currentScript.
function socialAdapter(): Plugin {
    let source: string
    const fileName = 'hoprift-social.js'
    const compile = async () => (await transformWithOxc(await readFile(source, 'utf8'), source)).code
    return {
        name: 'social-adapter',
        configResolved(config) {
            source = resolve(config.root, 'src/entries/hoprift-social.ts')
        },
        configureServer(server) {
            server.middlewares.use('/' + fileName, async (_req, res, next) => {
                try {
                    res.setHeader('Content-Type', 'text/javascript')
                    res.end(await compile())
                } catch (error) {
                    next(error)
                }
            })
        },
        buildStart() {
            this.addWatchFile(source)
        },
        async generateBundle() {
            this.emitFile({ type: 'asset', fileName, source: await compile() })
        },
    }
}

// Mirror the production query rewrite without a browser redirect.
function gameEntry({ middlewares }: Pick<ViteDevServer, 'middlewares'>) {
    middlewares.use((req: Connect.IncomingMessage & { url?: string }, _res, next) => {
        const url = new URL(req.url || '/', 'http://localhost')
        if (url.pathname === '/studio' || url.pathname.startsWith('/studio/')) {
            _res.writeHead(307, { Location:'http://127.0.0.1:5194/' })
            _res.end()
            return
        }
        const game = url.searchParams.get('play')
        if (url.pathname === '/' && (game === 'apex' || game === 'riptide' || game === 'castaway' || game === 'toypanic'))
            req.url = '/play.html' + url.search
        next()
    })
}
export default defineConfig({
    plugins: [origins(), socialAdapter(), { name: 'game-entry', configureServer: gameEntry, configurePreviewServer: gameEntry }],
    build: { rolldownOptions: { input: ['index.html','play.html','social.html','account-bridge.html'] } },
    server: {
        host: '127.0.0.1',
        port: 5189,
        strictPort: true,
        proxy: {
            '/api/auth': 'http://127.0.0.1:5190',
            '/api/': { target: 'http://127.0.0.1:5191', ws: true },
        },
    },
})
