import { defineConfig, type PreviewServer, type ViteDevServer } from 'vite'
import { createApi } from './server/api.ts'

function mockApi({ middlewares }: ViteDevServer | PreviewServer) {
    const role = process.env.OPS_ROLE ?? 'admin'
    if (role !== 'viewer' && role !== 'moderator' && role !== 'admin') throw Error('Invalid OPS_ROLE')
    const handle = createApi(role)
    middlewares.use('/api/ops', (request, response) => {
        const { origin, host } = request.headers
        if (origin && origin !== 'http://' + host) {
            response.writeHead(403).end()
            return
        }
        return handle(request, response)
    })
}

export default defineConfig({
    plugins: [{ name: 'ops-mock', configureServer: mockApi, configurePreviewServer: mockApi }],
    server: {
        host: '127.0.0.1',
        port: 5195,
        strictPort: true,
        cors: false,
        fs: {
            deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/server/**', '**/tests/**', '**/vite.config.ts'],
        },
    },
    preview: { host: '127.0.0.1', port: 4195, strictPort: true, cors: false },
})
