import { defineConfig, type ViteDevServer, type Connect } from 'vite'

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
        if (url.pathname === '/' && (game === 'apex' || game === 'riptide'))
            req.url = '/play.html' + url.search
        next()
    })
}
export default defineConfig({
    plugins: [{ name: 'game-entry', configureServer: gameEntry, configurePreviewServer: gameEntry }],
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
