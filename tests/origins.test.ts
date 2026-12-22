// Build the real bundles with explicit origins and check what ships.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { build } from 'vite'
import { readOrigins } from '../origins.config.ts'

const root = resolve(import.meta.dirname, '..')
const text = (dir: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(name => /\.(js|html)$/.test(name)).map(name => readFileSync(join(dir, name), 'utf8')).join('\n')

test('rejects partial, insecure and shared origins', () => {
    const env = { BUILD_HOPRIFT_ORIGIN: 'https://a.test', BUILD_STUDIO_ORIGIN: 'https://b.test', BUILD_PREVIEW_ORIGIN: 'https://c.test' }
    assert.equal(readOrigins(env).studio, 'https://b.test')
    assert.equal(readOrigins({}).studio, '')
    assert.throws(() => readOrigins({ BUILD_STUDIO_ORIGIN: 'https://b.test' }), /together/)
    assert.throws(() => readOrigins({ ...env, BUILD_STUDIO_ORIGIN: 'http://b.test' }), /HTTPS/)
    assert.throws(() => readOrigins({ ...env, BUILD_STUDIO_ORIGIN: 'https://b.test/x' }), /HTTPS/)
    assert.throws(() => readOrigins({ ...env, BUILD_STUDIO_ORIGIN: 'https://c.test' }), /separate/)
})
for (const [name, lobby, studio, preview] of [
    ['production', 'https://hoprift.com', 'https://studio.hoprift.com', 'https://preview.hoprift.com'],
    ['local', 'http://127.0.0.1:5189', 'http://127.0.0.1:5194', 'http://localhost:5197'],
]) test(name + ' bundle contains only its own origins', async t => {
    const outDir = mkdtempSync(join(tmpdir(), 'hoprift-origins-'))
    t.after(() => rmSync(outDir, { recursive: true, force: true }))
    Object.assign(process.env, { BUILD_HOPRIFT_ORIGIN: lobby, BUILD_STUDIO_ORIGIN: studio, BUILD_PREVIEW_ORIGIN: preview })
    await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } })
    const output = text(outDir)
    assert.ok(output.includes(studio))
    assert.ok(!output.includes('ahsmus.com'), 'legacy domain in bundle')
    assert.ok(output.includes(`content="${lobby}/og.png"`))
})
