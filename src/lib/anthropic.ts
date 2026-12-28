import 'server-only'
import Anthropic from '@anthropic-ai/sdk'
import { MessageStream } from '@anthropic-ai/sdk/lib/MessageStream'
import { currentAiScope, defaultSystemScope, reserveAiCall, settleAiCall, type AiReservation } from '@/lib/ai-spend/user-scope'
import type { RequestShape } from '@/lib/ai-spend/price'
import { AiBudgetError } from '@/lib/ai-spend/user-budget'
import { lighterRequest } from '@/lib/ai-spend/org-pool'

// The only way the app reaches the Anthropic API (src/test/ai-call-sites.test.ts fails CI on any other `new Anthropic(`).
//
// Every messages.create() and messages.stream() call is reserved before it is sent and settled when it ends
// (src/lib/ai-spend/user-scope.ts): inside a member's scope against the member's and their organization's month, outside one
// against the system pool. A refused call never reaches the API: create() rejects with an AiBudgetError, and a stream errors
// with it (wrapped by the SDK as `cause`; read it with aiBudgetMessage()). A member or organization past its budget gets the
// lighter model (the reservation says which), so the request is sent with that model.

let client: Anthropic | null = null

type AnyFn = (...args: unknown[]) => unknown

// The SDK starts a stream's request synchronously inside messages.stream() (MessageStream.createMessage → _run). To hold the
// request until its reservation is made, _run waits on the gate set just before that synchronous call. JavaScript runs the
// set, the call and the clear without anything in between, so the gate can only reach the stream it was set for.
// The gate resolves to the model the reservation picked; _createMessage (which the executor calls, after the gate) sends the
// request with it.
let pendingGate: Promise<string> | null = null
let runPatched = false
const MODEL = Symbol('nc-reserved-model')
type Gated = { [MODEL]?: string }
// A stream sends its request through its Messages resource's create(). That create() is the reserving wrapper below, so the
// stream (already reserved at messages.stream()) is given the SDK's own create instead: one reservation per stream, and the
// SDK's APIPromise (.withResponse()) it relies on.
const RAW_CREATE = new WeakMap<object, AnyFn>()
function patchStreamRun(): void {
  if (runPatched) return
  runPatched = true
  const proto = MessageStream.prototype as unknown as {
    _run: (executor: () => Promise<unknown>) => void
    _createMessage: (messages: unknown, params: RequestShape, options: unknown) => Promise<unknown>
  }
  const originalRun = proto._run
  proto._run = function (this: Gated, executor: () => Promise<unknown>) {
    const gate = pendingGate
    pendingGate = null
    return originalRun.call(
      this,
      gate
        ? () =>
            gate.then((model) => {
              this[MODEL] = model
              return executor()
            })
        : executor,
    )
  }
  const originalCreate = proto._createMessage
  proto._createMessage = function (this: Gated, messages: unknown, params: RequestShape, options: unknown) {
    const model = this[MODEL]
    const raw = messages && typeof messages === 'object' ? RAW_CREATE.get(messages) : undefined
    return originalCreate.call(this, raw ? { create: raw } : messages, model && model !== params.model ? lighterRequest(params, model) : params, options)
  }
}

/** Whether a failed call may have been billed: an answer from the API with a status was not; a dropped connection may have been. */
function maybeBilled(error: unknown): boolean {
  return !(error instanceof Anthropic.APIError && typeof error.status === 'number')
}

function usageOf(message: unknown): { usage: Anthropic.Usage; model?: string; stopReason?: string | null } | null {
  if (!message || typeof message !== 'object') return null
  const m = message as { model?: string; usage?: Anthropic.Usage; stop_reason?: string | null }
  return m.usage ? { usage: m.usage, model: m.model, stopReason: m.stop_reason } : null
}

function instrument(c: Anthropic): Anthropic {
  patchStreamRun()
  const messages = c.messages
  const create = messages.create.bind(messages) as unknown as AnyFn
  const stream = messages.stream.bind(messages) as unknown as AnyFn
  RAW_CREATE.set(messages, create)

  const reservingCreate = (send: AnyFn) => (params: RequestShape & { stream?: boolean }, options?: unknown) => {
    const scope = currentAiScope() ?? defaultSystemScope()
    return reserveAiCall(scope, params).then((r) =>
      Promise.resolve(send(r.model !== params.model ? lighterRequest(params, r.model) : params, options)).then(
        (msg) => {
          const u = usageOf(msg)
          // A raw stream (stream: true) carries no final usage here: the reservation is kept as spent.
          settleAiCall(r, u ?? { failed: true, sent: true })
          return msg
        },
        (error) => {
          settleAiCall(r, { failed: true, sent: maybeBilled(error) })
          throw error
        },
      ),
    )
  }
  messages.create = reservingCreate(create) as unknown as typeof messages.create
  // The beta surface (server tools behind a beta flag) is reserved the same way. Its stream and every batch are refused:
  // neither goes through a reservation, and nothing in the app uses them (batches run through the admin ops route).
  const beta = c.beta.messages
  beta.create = reservingCreate(beta.create.bind(beta) as unknown as AnyFn) as unknown as typeof beta.create
  const refuse = (what: string) => () => {
    console.error(`AI budget: ${what} is not reserved; refusing`)
    throw new AiBudgetError('system', 'unavailable')
  }
  beta.stream = refuse('beta.messages.stream') as unknown as typeof beta.stream
  messages.batches.create = refuse('messages.batches.create') as unknown as typeof messages.batches.create
  beta.batches.create = refuse('beta.messages.batches.create') as unknown as typeof beta.batches.create

  messages.stream = ((params: RequestShape, options?: unknown) => {
    const scope = currentAiScope() ?? defaultSystemScope()
    let reservation: AiReservation | null = null
    let connected = false
    let settled = false
    const gate = reserveAiCall(scope, params).then((r) => {
      reservation = r
      return r.model
    })
    gate.catch(() => undefined) // the stream reports a refusal as its own error
    pendingGate = gate
    let s: MessageStream
    try {
      s = stream(params, options) as MessageStream
    } finally {
      pendingGate = null
    }
    // The gate only holds a stream built from the MessageStream class patched above. Should the SDK ever build it from another
    // copy of that class, the request would start unreserved: stop it at once and refuse, loudly, rather than spend unbudgeted.
    if (!(s instanceof MessageStream)) {
      console.error('AI budget: MessageStream was not the patched class; refusing the stream')
      ;(s as { abort?: () => void }).abort?.()
      void gate.then(() => reservation && settleAiCall(reservation, { failed: true, sent: true }), () => undefined)
      throw new AiBudgetError(scope.feature, 'unavailable')
    }
    const fail = (error: unknown) => {
      if (!reservation || settled) return
      settled = true
      settleAiCall(reservation, { failed: true, sent: connected || maybeBilled(error) })
    }
    s.on('connect', () => {
      connected = true
    })
    s.on('finalMessage', (msg) => {
      if (!reservation || settled) return
      settled = true
      settleAiCall(reservation, usageOf(msg) ?? { failed: true, sent: true })
    })
    s.on('error', fail)
    s.on('abort', fail)
    return s
  }) as unknown as typeof messages.stream

  return c
}

/** The same instrumentation for a client built with test options (a fake fetch). The app uses getAnthropicClient(). */
export const instrumentAnthropicClient = (c: Anthropic): Anthropic => instrument(c)

export function getAnthropicClient(): Anthropic {
  if (!client) client = instrument(new Anthropic())
  return client
}

/** Log prompt-cache usage for a call so cache hit rate is visible in runtime logs. */
export function logCacheUsage(label: string, usage: Anthropic.Usage): void {
  console.log(
    `[anthropic-cache] ${label} read=${usage.cache_read_input_tokens ?? 0} write=${usage.cache_creation_input_tokens ?? 0} uncached=${usage.input_tokens}`,
  )
}
