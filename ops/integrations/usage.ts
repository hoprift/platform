import type { Operation } from '../contracts.ts'

export type TokenUsage = Partial<Pick<Operation, 'inputTokens' | 'outputTokens' | 'cachedTokens' | 'reasoningTokens'>>

function record(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function count(...values: unknown[]) {
    return values.find(
        (value): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
    )
}

// Accept a response or its usage object. Omitted counts are unknown, including
// the input/output split if the provider reports only a combined total.
export function normalizeUsage(raw: unknown): TokenUsage {
    const response = record(raw)
    const usage = record(response.usage ?? response.usageMetadata ?? response)
    const total = count(usage.total_tokens, usage.totalTokens, usage.totalTokenCount)
    let input = count(
        usage.inputTokens,
        usage.input_tokens,
        usage.prompt_tokens,
        usage.promptTokens,
        usage.promptTokenCount,
    )
    let output = count(usage.outputTokens, usage.output_tokens, usage.completion_tokens, usage.completionTokens)
    const cached = count(
        usage.cachedTokens,
        usage.cached_tokens,
        usage.cachedInputTokens,
        record(usage.input_tokens_details).cached_tokens,
        record(usage.prompt_tokens_details).cached_tokens,
        usage.cachedContentTokenCount,
        usage.cache_read_input_tokens,
    )
    const reasoning = count(
        usage.reasoningTokens,
        usage.reasoning_tokens,
        record(usage.output_tokens_details).reasoning_tokens,
        record(usage.completion_tokens_details).reasoning_tokens,
        usage.thoughtsTokenCount,
    )

    // Anthropic reports cache reads and writes separately from regular input.
    // Only reads count as cache hits. Other providers include hits in input.
    if (
        usage.input_tokens !== undefined &&
        (usage.cache_read_input_tokens !== undefined || usage.cache_creation_input_tokens !== undefined)
    ) {
        const read = count(usage.cache_read_input_tokens ?? 0)
        const write = count(usage.cache_creation_input_tokens ?? 0)
        const regular = count(usage.input_tokens)
        input =
            regular !== undefined && read !== undefined && write !== undefined
                ? count(regular + read + write)
                : undefined
    }
    if (usage.promptTokenCount !== undefined && usage.toolUsePromptTokenCount !== undefined) {
        const tool = count(usage.toolUsePromptTokenCount)
        if (input === undefined || tool === undefined) return {}
        input = count(input + tool)
    }
    // Gemini's candidate count excludes thoughts. Prefer the inclusive total
    // when available, since a response may have no candidates.
    if (total !== undefined) {
        if (input === undefined && output !== undefined) input = count(total - output)
        if (output === undefined && input !== undefined) output = count(total - input)
    }
    const candidates = count(usage.candidatesTokenCount)
    if (output === undefined && candidates !== undefined) output = count(candidates + (reasoning ?? 0))

    if (total !== undefined && input !== undefined && output !== undefined && input + output !== total) return {}
    const result: TokenUsage = {}
    if (input !== undefined) result.inputTokens = input
    if (output !== undefined) result.outputTokens = output
    if (cached !== undefined && (input === undefined || cached <= input)) result.cachedTokens = cached
    if (reasoning !== undefined && (output === undefined || reasoning <= output)) result.reasoningTokens = reasoning
    return result
}

// Supply the model's rates for this call. Omit a subset rate only when
// those tokens are billed like the rest of the corresponding total.
export interface RatesUsdPerMillion {
    input: number
    output: number
    cachedInput?: number
    reasoningOutput?: number
}

function subtotal(total: number | undefined, subset: number | undefined, rate: number, subsetRate = rate) {
    if (total === undefined || count(total) === undefined) return undefined
    if (![rate, subsetRate].every((price) => Number.isFinite(price) && price >= 0)) return undefined
    if (subset === undefined) return rate === subsetRate ? total * rate : undefined
    if (count(subset) === undefined || subset > total) return undefined
    return (total - subset) * rate + subset * subsetRate
}

export function estimateCostUsd(usage: TokenUsage, rates: RatesUsdPerMillion): number | undefined {
    const input = subtotal(usage.inputTokens, usage.cachedTokens, rates.input, rates.cachedInput)
    const output = subtotal(usage.outputTokens, usage.reasoningTokens, rates.output, rates.reasoningOutput)
    if (input === undefined || output === undefined) return undefined
    const cost = (input + output) / 1e6
    return Number.isFinite(cost) ? cost : undefined
}

// Operation requires all four counters, even for flat pricing. Only spread
// these fields into an operation when the provider supplied complete usage.
export function pricedUsage(
    raw: unknown,
    rates: RatesUsdPerMillion,
): Pick<Operation, keyof TokenUsage | 'costUsd'> | undefined {
    const usage = normalizeUsage(raw)
    const { inputTokens, outputTokens, cachedTokens, reasoningTokens } = usage
    if (
        inputTokens === undefined ||
        outputTokens === undefined ||
        cachedTokens === undefined ||
        reasoningTokens === undefined
    )
        return undefined
    const costUsd = estimateCostUsd(usage, rates)
    if (costUsd === undefined) return undefined
    return { inputTokens, outputTokens, cachedTokens, reasoningTokens, costUsd }
}
