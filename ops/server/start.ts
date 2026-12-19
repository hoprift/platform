import { fileURLToPath } from 'node:url'
import { isAbsolute, resolve, sep } from 'node:path'
import { staffAuth } from './auth.ts'
import { openStore } from './store.ts'
import { consoleServer } from './http.ts'

function required(name: string) {
    const value = process.env[name]
    if (!value) throw Error('Missing ' + name)
    return value
}
process.umask(0o077)
const environment = required('OPS_ENVIRONMENT')
if (environment !== 'staging' && environment !== 'production') throw Error('Invalid OPS_ENVIRONMENT')
const origin = new URL(required('OPS_ORIGIN'))
if (
    origin.origin !== required('OPS_ORIGIN') ||
    !(
        origin.protocol === 'https:' ||
        (environment === 'staging' &&
            origin.protocol === 'http:' &&
            ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname))
    )
)
    throw Error('Use an HTTPS origin, or loopback HTTP for local staging.')
const port = Number(process.env.PORT ?? '5196')
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid PORT')
const identify = staffAuth(required('OPS_AUTH_ORIGIN'), required('OPS_STAFF'))
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const file = required('OPS_STORE')
if (!isAbsolute(file) || (resolve(file) + sep).startsWith(dist))
    throw Error('OPS_STORE must be an absolute path outside the served build.')
const store = openStore(file, environment)
const server = consoleServer(
    dist,
    store,
    origin.origin,
    identify,
    required('OPS_INGEST_TOKEN'),
    required('OPS_POLICY_TOKEN'),
)
server.listen(port, '127.0.0.1', () => console.log('Hoprift Ops ' + environment + ' listening on 127.0.0.1:' + port))
for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, () => {
        server.close(() => store.close())
        server.closeAllConnections()
    })
