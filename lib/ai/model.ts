// Provider-agnostic model adapter (architecture doc §3).
//
// Calls the OpenAI REST API via `fetch` (no SDK) so the adapter runs in Convex's
// default (non-Node) runtime — lower latency for the conversion-critical preview,
// and a Convex action that uses it needs no `"use node"` (so it can co-locate
// with mutations). Provider-swappable; model IDs stay env-overridable (the doc's
// gpt-5.4* names may differ from what's live on the account).

export type ModelRole = 'strong' | 'writer' | 'judge' | 'embed'

// Logical roles → concrete model IDs, overridable by env. Centralized so a model
// rename is one edit, not a grep-and-replace across call sites.
export const MODEL_IDS: Record<ModelRole, string> = {
  strong: process.env.WONDER_MODEL_STRONG ?? 'gpt-5.5', // preview + high-stakes
  writer: process.env.WONDER_MODEL_WRITER ?? 'gpt-5.4-mini', // dailies + deep-dives
  judge: process.env.WONDER_MODEL_JUDGE ?? 'gpt-5.4-nano', // split judge / factcheck
  embed: process.env.WONDER_MODEL_EMBED ?? 'text-embedding-3-small',
}

// USD per 1M tokens (June 2026 standard tier; batch ≈ 50% off, prompt cache ≈ 90%
// off input). Used by estimateCost; estimateCost returns 0 for unknown ids.
export const PRICE_PER_M: Record<string, { input: number; output: number }> = {
  // OpenAI
  'gpt-5.5': { input: 5, output: 30 },
  'gpt-5.4': { input: 2.5, output: 15 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25 },
  'gpt-4o': { input: 2.5, output: 10 }, // legacy fallback
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  // Google Gemini
  'gemini-3.1-pro': { input: 2, output: 12 },
  'gemini-3.5-flash': { input: 1.5, output: 9 },
  'gemini-3-flash': { input: 0.5, output: 3 },
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  // Anthropic Claude
  'fable-5': { input: 10, output: 50 },
  'claude-opus-4-8': { input: 5, output: 25 },
  'claude-sonnet-4-6': { input: 3, output: 15 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
  // Embeddings
  'text-embedding-3-small': { input: 0.02, output: 0 },
}

export type TokenUsage = { inputTokens: number; outputTokens: number }

export function estimateCost(model: string, usage: TokenUsage): number {
  const p = PRICE_PER_M[model]
  if (!p) return 0
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000
}

export type GenerateArgs = {
  model: string
  system: string
  user: string
  temperature?: number
  maxOutputTokens?: number
  // When set, the provider is asked for JSON conforming to this JSON Schema.
  jsonSchema?: { name: string; schema: Record<string, unknown> }
}

export type GenerateResult = {
  text: string
  usage: TokenUsage
  costUsd: number
}

export type EmbedResult = { embeddings: number[][]; costUsd: number }

export interface ModelProvider {
  generate(args: GenerateArgs): Promise<GenerateResult>
  embed(texts: string[], model?: string): Promise<EmbedResult>
}

// --- OpenAI implementation (REST via fetch) --------------------------------

type ChatCompletionResponse = {
  choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>
  usage?: { prompt_tokens?: number; completion_tokens?: number }
}
type EmbeddingsResponse = {
  data?: Array<{ embedding: number[] }>
  usage?: { prompt_tokens?: number; total_tokens?: number }
}

export function createOpenAIProvider(opts?: { apiKey?: string; baseUrl?: string }): ModelProvider {
  const apiKey = () => opts?.apiKey ?? process.env.OPENAI_API_KEY ?? ''
  const base = opts?.baseUrl ?? 'https://api.openai.com/v1'
  const authHeaders = () => ({ Authorization: `Bearer ${apiKey()}`, 'Content-Type': 'application/json' })

  return {
    async generate(args: GenerateArgs): Promise<GenerateResult> {
      const body: Record<string, unknown> = {
        model: args.model,
        messages: [
          { role: 'system', content: args.system },
          { role: 'user', content: args.user },
        ],
      }
      // Opt-in only: reasoning models (e.g. gpt-5.5) reject a non-default
      // temperature with a 400. Callers pass it only for models that allow it.
      if (args.temperature !== undefined) body.temperature = args.temperature
      if (args.maxOutputTokens) body.max_completion_tokens = args.maxOutputTokens
      if (args.jsonSchema) {
        // strict:false — the schema guides generation, but OpenAI's strict mode
        // rejects any schema with optional fields (zod's toJSONSchema omits them
        // from `required`). zod's validateArticleOutput is the hard gate instead.
        body.response_format = {
          type: 'json_schema',
          json_schema: { name: args.jsonSchema.name, strict: false, schema: args.jsonSchema.schema },
        }
      }

      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(`OpenAI chat ${res.status}: ${await res.text()}`)
      const data = (await res.json()) as ChatCompletionResponse

      const text = data.choices?.[0]?.message?.content ?? ''
      const usage: TokenUsage = {
        inputTokens: data.usage?.prompt_tokens ?? 0,
        outputTokens: data.usage?.completion_tokens ?? 0,
      }
      return { text, usage, costUsd: estimateCost(args.model, usage) }
    },

    async embed(texts: string[], model: string = MODEL_IDS.embed): Promise<EmbedResult> {
      const res = await fetch(`${base}/embeddings`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ model, input: texts }),
      })
      if (!res.ok) throw new Error(`OpenAI embeddings ${res.status}: ${await res.text()}`)
      const data = (await res.json()) as EmbeddingsResponse
      const inputTokens = data.usage?.total_tokens ?? data.usage?.prompt_tokens ?? 0
      return {
        embeddings: (data.data ?? []).map((d) => d.embedding),
        costUsd: estimateCost(model, { inputTokens, outputTokens: 0 }),
      }
    },
  }
}

// --- Google Gemini implementation (REST via fetch) -------------------------
// JSON via responseMimeType (no formal schema dialect translation); callers use
// a fence-tolerant parser + zod as the contract gate. Embeddings stay on OpenAI.

type GeminiResponse = {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
}

export function createGeminiProvider(opts?: { apiKey?: string }): ModelProvider {
  const apiKey = () => opts?.apiKey ?? process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? ''
  return {
    async generate(args: GenerateArgs): Promise<GenerateResult> {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${args.model}:generateContent?key=${apiKey()}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: args.system }] },
            contents: [{ role: 'user', parts: [{ text: args.user }] }],
            generationConfig: {
              ...(args.temperature !== undefined ? { temperature: args.temperature } : {}),
              responseMimeType: args.jsonSchema ? 'application/json' : undefined,
              ...(args.maxOutputTokens ? { maxOutputTokens: args.maxOutputTokens } : {}),
            },
          }),
        },
      )
      if (!res.ok) throw new Error(`Gemini ${res.status}: ${await res.text()}`)
      const data = (await res.json()) as GeminiResponse
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? '').join('')
      const usage: TokenUsage = {
        inputTokens: data.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: data.usageMetadata?.candidatesTokenCount ?? 0,
      }
      return { text, usage, costUsd: estimateCost(args.model, usage) }
    },
    async embed(): Promise<EmbedResult> {
      throw new Error('Gemini embeddings not wired — embeddings use OpenAI')
    },
  }
}

// --- Anthropic Claude implementation (REST via fetch) ----------------------
// JSON via prompt instruction (no response_format); the fence-tolerant parser +
// zod are the contract gate. Embeddings: Anthropic has none — use OpenAI.

type AnthropicResponse = {
  content?: Array<{ type: string; text?: string }>
  usage?: { input_tokens?: number; output_tokens?: number }
}

export function createAnthropicProvider(opts?: { apiKey?: string }): ModelProvider {
  const apiKey = () => opts?.apiKey ?? process.env.ANTHROPIC_API_KEY ?? ''
  return {
    async generate(args: GenerateArgs): Promise<GenerateResult> {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey(),
          'anthropic-version': '2023-06-01',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model: args.model,
          // 8192 headroom so a deep-depth article + large visual + JSON wrapper
          // doesn't truncate mid-JSON (Anthropic returns a partial on max_tokens).
          max_tokens: args.maxOutputTokens ?? 8192,
          ...(args.temperature !== undefined ? { temperature: args.temperature } : {}),
          system: args.system,
          messages: [{ role: 'user', content: args.user }],
        }),
      })
      if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`)
      const data = (await res.json()) as AnthropicResponse
      const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
      const usage: TokenUsage = {
        inputTokens: data.usage?.input_tokens ?? 0,
        outputTokens: data.usage?.output_tokens ?? 0,
      }
      return { text, usage, costUsd: estimateCost(args.model, usage) }
    },
    async embed(): Promise<EmbedResult> {
      throw new Error('Anthropic has no embeddings API — embeddings use OpenAI')
    },
  }
}

// Route a model id to its provider by prefix. The default is OpenAI.
export function providerForModel(model: string): ModelProvider {
  if (model.startsWith('gemini')) return createGeminiProvider()
  if (model.startsWith('claude') || model.startsWith('fable')) return createAnthropicProvider()
  return createOpenAIProvider()
}
