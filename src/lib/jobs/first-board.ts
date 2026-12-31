// Which job list a member gets first (Find a job). Pure: no database, no imports, so the order of the choices is tested on its own.
//
// A server that already holds the board ranks all of it in about a second. A server that has just started would have to load ~640k jobs
// first (11-33 s in December 2026, and sometimes it ran out of memory), so it answers from a short database read instead
// (board-quick.ts). Nothing here waits without a limit: a member gets a list, or the error screen with a way to retry.

/** How long a server that holds the board may take before the quick list is used instead. */
export const HELD_BOARD_WAIT_MS = 8_000
/** How long the quick list may take before the whole board is waited for. */
export const QUICK_BOARD_WAIT_MS = 12_000
/** The last resort: how long the whole board may take before the member gets the error screen. */
export const FULL_BOARD_WAIT_MS = 30_000

const LATE = Symbol('late')

/** The work's result, or LATE once `ms` have passed. A failure is the work's own error. */
async function within<T>(work: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), ms)
  })
  // The loser of the race must not become an unhandled rejection.
  work.catch(() => {})
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer))
}

export async function firstBoard<T>(opts: {
  /** This server already holds the board, so ranking all of it is quick. */
  held: boolean
  full: () => Promise<T>
  /** The short database read; null when it found too little to stand in for the whole board. */
  quick: () => Promise<T | null>
  /** The error for the last resort running out of time. */
  late: () => Error
  waits?: { held?: number; quick?: number; full?: number }
}): Promise<T> {
  let running: Promise<T> | null = null
  const full = () => (running ??= opts.full())
  if (opts.held) {
    const got = await within(full(), opts.waits?.held ?? HELD_BOARD_WAIT_MS).catch((error) => {
      console.error('Job board: the held board could not be ranked, reading a quick list', error)
      return LATE as typeof LATE
    })
    if (got !== LATE) return got as T
  }
  const quick = await within(opts.quick(), opts.waits?.quick ?? QUICK_BOARD_WAIT_MS).catch((error) => {
    console.error('Job board: quick list failed, loading the whole board', error)
    return null
  })
  if (quick !== null && quick !== LATE) return quick as T
  const got = await within(full(), opts.waits?.full ?? FULL_BOARD_WAIT_MS)
  if (got === LATE) throw opts.late()
  return got as T
}
