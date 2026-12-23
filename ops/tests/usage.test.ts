import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateCostUsd, normalizeUsage, pricedUsage } from '../integrations/usage.ts'

test('response and chat counters include cached input and reasoning output exactly once', () => {
    const expected = { inputTokens: 20, outputTokens: 9, cachedTokens: 5, reasoningTokens: 3 }
    assert.deepEqual(
        normalizeUsage({
            usage: {
                input_tokens: 20,
                input_tokens_details: { cached_tokens: 5 },
                output_tokens: 9,
                output_tokens_details: { reasoning_tokens: 3 },
                total_tokens: 29,
            },
        }),
        expected,
    )
    assert.deepEqual(
        normalizeUsage({
            prompt_tokens: 20,
            prompt_tokens_details: { cached_tokens: 5 },
            completion_tokens: 9,
            completion_tokens_details: { reasoning_tokens: 3 },
        }),
        expected,
    )
    assert.deepEqual(normalizeUsage(expected), expected)
})

test('exclusive provider counts are converted to inclusive operation totals', () => {
    const expected = { inputTokens: 20, outputTokens: 9, cachedTokens: 5 }
    assert.deepEqual(
        normalizeUsage({
            input_tokens: 12,
            cache_read_input_tokens: 5,
            cache_creation_input_tokens: 3,
            output_tokens: 9,
        }),
        expected,
    )
    const usageMetadata = {
        promptTokenCount: 20,
        cachedContentTokenCount: 5,
        candidatesTokenCount: 6,
        thoughtsTokenCount: 3,
    }
    for (const metadata of [usageMetadata, { ...usageMetadata, totalTokenCount: 29 }]) {
        assert.deepEqual(normalizeUsage({ usageMetadata: metadata }), { ...expected, reasoningTokens: 3 })
    }
})

test('only infer a missing side from a valid total and preserve explicit zeroes', () => {
    assert.deepEqual(normalizeUsage({ promptTokens: 10, totalTokens: 10, cachedInputTokens: 0 }), {
        inputTokens: 10,
        outputTokens: 0,
        cachedTokens: 0,
    })
    assert.deepEqual(normalizeUsage({ completion_tokens: 2, total_tokens: 12, reasoning_tokens: 0 }), {
        inputTokens: 10,
        outputTokens: 2,
        reasoningTokens: 0,
    })
    assert.deepEqual(normalizeUsage({ total_tokens: 12 }), {})
    assert.deepEqual(normalizeUsage(null), {})
    assert.deepEqual(
        normalizeUsage({ input_tokens: -1, output_tokens: '3', cached_tokens: 0.1, reasoning_tokens: Infinity }),
        {},
    )
    assert.deepEqual(normalizeUsage({ input_tokens: 4, cached_tokens: 5, total_tokens: 1 }), { inputTokens: 4 })
})

test('operation cost replaces subset rates and retains sub-cent precision', () => {
    const raw = {
        usage: {
            prompt_tokens: 20,
            completion_tokens: 9,
            prompt_tokens_details: { cached_tokens: 5 },
            completion_tokens_details: { reasoning_tokens: 3 },
        },
    }
    const rates = { input: 2, output: 8, cachedInput: 0.5, reasoningOutput: 10 }
    assert.deepEqual(pricedUsage(raw, rates), {
        inputTokens: 20,
        outputTokens: 9,
        cachedTokens: 5,
        reasoningTokens: 3,
        costUsd: (15 * 2 + 5 * 0.5 + 6 * 8 + 3 * 10) / 1e6,
    })
    assert.equal(estimateCostUsd(normalizeUsage(raw), { input: 1, output: 3 }), 47 / 1e6)
})

test('incomplete or invalid metering stays unknown, explicit free usage costs zero', () => {
    const usage = { inputTokens: 20, outputTokens: 9 }
    const rates = { input: 2, output: 8 }
    assert.equal(pricedUsage(usage, rates), undefined)
    assert.equal(estimateCostUsd(usage, { ...rates, cachedInput: 0 }), undefined)
    assert.equal(estimateCostUsd(usage, { ...rates, reasoningOutput: 5 }), undefined)
    assert.equal(estimateCostUsd({ inputTokens: 0 }, rates), undefined)
    assert.equal(estimateCostUsd({ ...usage, cachedTokens: 21 }, rates), undefined)
    for (const input of [-1, NaN, Infinity]) assert.equal(estimateCostUsd(usage, { ...rates, input }), undefined)
    assert.equal(pricedUsage({ ...usage, cachedTokens: 0, reasoningTokens: 0 }, { input: 0, output: 0 })?.costUsd, 0)
})

test('tool prompts are input and contradictory totals cannot be priced', () => {
    assert.deepEqual(
        normalizeUsage({
            promptTokenCount: 100,
            toolUsePromptTokenCount: 40,
            candidatesTokenCount: 20,
            thoughtsTokenCount: 3,
            totalTokenCount: 163,
        }),
        { inputTokens: 140, outputTokens: 23, reasoningTokens: 3 },
    )
    assert.deepEqual(
        normalizeUsage({ inputTokens: 10, outputTokens: 20, totalTokens: 1, cachedTokens: 0, reasoningTokens: 0 }),
        {},
    )
})
