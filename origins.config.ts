import type { Plugin } from 'vite'

// Self-hosted images fix the public origins at build time. Without these variables the
// existing hostname rules and local development defaults apply.
const names = ['HOPRIFT', 'STUDIO', 'PREVIEW'] as const
const loopback = ['localhost', '127.0.0.1']

export function readOrigins(env: Record<string, string | undefined> = process.env) {
    const given = names.filter((name) => env[`BUILD_${name}_ORIGIN`])
    if (given.length && given.length !== names.length)
        throw Error('Set BUILD_HOPRIFT_ORIGIN, BUILD_STUDIO_ORIGIN and BUILD_PREVIEW_ORIGIN together')
    const values = names.map((name) => {
        const value = env[`BUILD_${name}_ORIGIN`] ?? ''
        if (!value) return ''
        const url = new URL(value)
        if (url.origin !== value || !(url.protocol === 'https:' || (url.protocol === 'http:' && loopback.includes(url.hostname))))
            throw Error(`BUILD_${name}_ORIGIN must be an HTTPS origin or loopback HTTP: ${value}`)
        return value
    })
    if (given.length && new Set(values).size !== names.length) throw Error('Lobby, Studio and preview need separate origins')
    const [hoprift, studio, preview] = values
    return { hoprift, studio, preview }
}

export function origins(): Plugin {
    const { hoprift, studio, preview } = readOrigins()
    return {
        name: 'public-origins',
        config: () => ({
            define: {
                'import.meta.env.BUILD_HOPRIFT_ORIGIN': JSON.stringify(hoprift),
                'import.meta.env.BUILD_STUDIO_ORIGIN': JSON.stringify(studio),
                'import.meta.env.BUILD_PREVIEW_ORIGIN': JSON.stringify(preview),
            },
        }),
        transformIndexHtml: (html) => hoprift
            ? html.replaceAll('https://studio.hoprift.ahsmus.com', studio).replaceAll('https://hoprift.ahsmus.com', hoprift)
            : html,
    }
}
