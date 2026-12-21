// List prices in dollars per million tokens (Anthropic API first-party rates, checked 2026-12-21). Update here when a model or
// its price changes. A model that is not listed here cannot be priced, and a member's call to it is refused (user-scope.ts):
// src/test/ai-user-budget.test.ts fails CI when code names a model this table does not price.
//
// Claude Haiku 5.5 is $0.10 / $0.50 for a prompt up to 100K tokens and $0.50 / $2.50 beyond (`long`).
interface Price {
  input: number
  output: number
  long?: { above: number; input: number; output: number }
}

const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-opus-5': { input: 5, output: 25 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-sonnet-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, long: { above: 100_000, input: 0.5, output: 2.5 } },
  'claude-haiku-4-5': { input: 1, output: 5 },
  'claude-haiku-4-5-20251001': { input: 1, output: 5 },
}

/** Cache writes bill at 1.25x input (5-minute TTL; we never ask for the 1-hour TTL) and cache reads at 0.1x. */
const CACHE_WRITE = 1.25
const CACHE_READ = 0.1

/** The price for a model id, with a dated snapshot id (`claude-haiku-4-5-20251001`) falling back to its family alias. */
export function priceFor(model: string): { input: number; output: number } | null {
  const p = fullPrice(model)
  return p ? { input: p.input, output: p.output } : null
}

function fullPrice(model: string): Price | null {
  return PRICES[model] ?? PRICES[model.replace(/-\d{8}$/, '')] ?? null
}

export interface ModelUsage {
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens?: number | null
  cache_read_input_tokens?: number | null
}

/** The per-million rates that apply to a prompt of this many tokens (the long-context tier past its threshold). */
function ratesFor(p: Price, promptTokens: number): { input: number; output: number } {
  return p.long && promptTokens > p.long.above ? { input: p.long.input, output: p.long.output } : { input: p.input, output: p.output }
}

/** Dollars for one finished call from the usage the API reported, or null for a model with no listed price. */
export function estimateCallCostUsd(model: string, usage: ModelUsage): number | null {
  const p = fullPrice(model)
  if (!p) return null
  const write = usage.cache_creation_input_tokens ?? 0
  const read = usage.cache_read_input_tokens ?? 0
  const r = ratesFor(p, usage.input_tokens + write + read)
  const input = usage.input_tokens * r.input + write * r.input * CACHE_WRITE + read * r.input * CACHE_READ
  return (input + usage.output_tokens * r.output) / 1_000_000
}

// ── Worst case, before the call ──────────────────────────────────────────────
//
// The most a request can cost, so a budget can be reserved before it is sent. Every part is an upper bound:
//   - prompt tokens: a token is at least one UTF-8 byte, so the byte length of the JSON request (system, messages, tools,
//     output format) bounds the text; each image or document block adds IMAGE_OR_DOC_TOKENS on top of its own bytes; and
//     PROMPT_OVERHEAD_TOKENS covers what the API adds itself (the tool-use and structured-output system prompts);
//   - every prompt token is priced as a cache write (1.25x), the dearest way it can bill;
//   - output is max_tokens, which caps everything the model writes, thinking included;
//   - the long-context rates apply whenever the bound passes their threshold.
// A request that asks for a non-standard speed (fast mode) or a server-side fallback model is not priced (null).
//
// Server tools (web search, web fetch) run a loop inside one request: each use adds its result to the prompt and samples
// again. Bound: with U uses allowed (max_uses, required), at most U + 1 samplings, each reading the prompt plus every result
// (a search result at most SEARCH_RESULT_TOKENS, a fetch at most its max_content_tokens, required), each writing at most
// max_tokens; plus $10 per 1,000 searches. Any other server tool, or one without those limits, is not priced.

export const IMAGE_OR_DOC_TOKENS = 20_000
export const PROMPT_OVERHEAD_TOKENS = 4_000
export const SEARCH_RESULT_TOKENS = 50_000
export const SEARCH_USD = 0.01

const utf8Bytes = (s: string): number => Buffer.byteLength(s, 'utf8')

function countMediaBlocks(value: unknown): number {
  if (!value || typeof value !== 'object') return 0
  if (Array.isArray(value)) return value.reduce((n: number, v) => n + countMediaBlocks(v), 0)
  const o = value as Record<string, unknown>
  const own = o.type === 'image' || o.type === 'document' ? 1 : 0
  return own + Object.values(o).reduce((n: number, v) => n + countMediaBlocks(v), 0)
}

export interface RequestShape {
  model: string
  max_tokens: number
  system?: unknown
  messages?: unknown
  tools?: unknown
  tool_choice?: unknown
  output_config?: unknown
  speed?: unknown
  fallbacks?: unknown
}

/** An upper bound on the prompt tokens of a request. */
export function promptTokensUpperBound(req: RequestShape): number {
  const body = JSON.stringify({ system: req.system ?? null, messages: req.messages ?? null, tools: req.tools ?? null, tool_choice: req.tool_choice ?? null, output_config: req.output_config ?? null })
  return utf8Bytes(body) + countMediaBlocks(req.messages) * IMAGE_OR_DOC_TOKENS + countMediaBlocks(req.system) * IMAGE_OR_DOC_TOKENS + PROMPT_OVERHEAD_TOKENS
}

/** Server tools in a request: uses allowed, the most their results add to the prompt, the search fee. Null: cannot be bounded. */
export function serverToolBound(tools: unknown): { uses: number; resultTokens: number; feeUsd: number } | null {
  let uses = 0
  let resultTokens = 0
  let feeUsd = 0
  for (const t of Array.isArray(tools) ? tools : []) {
    const type = String((t as { type?: unknown })?.type ?? 'custom')
    if (type === 'custom') continue
    const maxUses = Number((t as { max_uses?: unknown }).max_uses)
    if (/^web_search_/.test(type)) {
      if (!Number.isInteger(maxUses) || maxUses <= 0) return null
      uses += maxUses
      resultTokens += maxUses * SEARCH_RESULT_TOKENS
      feeUsd += maxUses * SEARCH_USD
    } else if (/^web_fetch_/.test(type)) {
      const perFetch = Number((t as { max_content_tokens?: unknown }).max_content_tokens)
      if (!Number.isInteger(maxUses) || maxUses <= 0 || !Number.isFinite(perFetch) || perFetch <= 0) return null
      uses += maxUses
      // The page text plus its wrapping: a little headroom on max_content_tokens.
      resultTokens += maxUses * (perFetch + 2_000)
    } else if ('input_schema' in (t as object)) {
      continue // a client tool with an explicit type
    } else {
      return null
    }
  }
  return { uses, resultTokens, feeUsd }
}

/** The most this request can cost in dollars, or null when it cannot be priced (unlisted model, fast mode, fallbacks, an unbounded server tool). */
export function worstCaseCostUsd(req: RequestShape): number | null {
  const p = fullPrice(req.model)
  if (!p) return null
  if (req.speed != null && req.speed !== 'standard') return null
  if (req.fallbacks != null) return null
  const maxOut = Number(req.max_tokens)
  if (!Number.isFinite(maxOut) || maxOut <= 0) return null
  const server = serverToolBound(req.tools)
  if (!server) return null
  const prompt = promptTokensUpperBound(req)
  const samplings = server.uses + 1
  // Every sampling reads the whole prompt as it stands at the end, and writes up to max_tokens (which also joins the prompt).
  const promptPerSampling = prompt + server.resultTokens + (samplings - 1) * maxOut
  const r = ratesFor(p, promptPerSampling)
  return (samplings * (promptPerSampling * r.input * CACHE_WRITE + maxOut * r.output)) / 1_000_000 + server.feeUsd
}
