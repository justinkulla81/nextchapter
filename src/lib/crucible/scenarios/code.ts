import type { CrucibleArtifactLine, CrucibleQaScenario } from '../variants'

// Extra QA scenarios for the CODE track — see the scenario pool in ../variants.ts.

// Turns an array of code strings into numbered artifact lines (from 1).
function numbered(texts: string[]): CrucibleArtifactLine[] {
  return texts.map((text, i) => ({ line: i + 1, text }))
}

const NOTHING_LABEL = 'Nothing here needs to change — this is safe to ship as-is'

// ── EASY 2: order history pagination. Defect: offset = page * PAGE_SIZE with
// pages numbered from 1, so page 1 skips the newest 20 orders (and a customer
// with fewer than 20 orders sees an empty list). Herring: a commented-out
// orderBy line left in the query.
const CODE_EASY_2_LINES = numbered([
  '// GET /account/orders?page=1: a customer\'s order history, newest first',
  'const PAGE_SIZE = 20;',
  '',
  'export async function listMyOrders(req: Request, res: Response) {',
  '  const userId = req.session.userId;',
  '  if (!userId) {',
  '    return res.status(401).json({ error: "not_signed_in" });',
  '  }',
  '  const page = Math.max(1, Number(req.query.page) || 1);',
  '  const offset = page * PAGE_SIZE;',
  '  const orders = await db.orders.find({',
  '    where: { userId },',
  '    // orderBy: { id: "desc" },',
  '    orderBy: { createdAt: "desc" },',
  '    limit: PAGE_SIZE,',
  '    skip: offset,',
  '  });',
  '  const total = await db.orders.count({ where: { userId } });',
  '  return res.json({',
  '    orders,',
  '    page,',
  '    totalPages: Math.ceil(total / PAGE_SIZE),',
  '  });',
  '}',
])

// ── EASY 3: password reset. Defect: the age check is reversed (ageMs <
// TOKEN_TTL_MS rejects fresh links and accepts any link older than 30
// minutes, forever). Herring: a TODO comment left in shipped code.
const CODE_EASY_3_LINES = numbered([
  '// POST /reset-password: finishes a password reset from the emailed link',
  'const TOKEN_TTL_MS = 30 * 60 * 1000; // links are good for 30 minutes',
  '',
  'export async function resetPassword(tokenValue: string, newPassword: string) {',
  '  const token = await db.resetTokens.findByValue(tokenValue);',
  '  if (!token || token.usedAt) {',
  '    return { ok: false, reason: "invalid_link" };',
  '  }',
  '  const ageMs = Date.now() - token.createdAt.getTime();',
  '  if (ageMs < TOKEN_TTL_MS) {',
  '    return { ok: false, reason: "link_expired" };',
  '  }',
  '  if (newPassword.length < 10) {',
  '    return { ok: false, reason: "password_too_short" };',
  '  }',
  '  const hash = await bcrypt.hash(newPassword, 12);',
  '  await db.users.update(token.userId, { passwordHash: hash });',
  '  await db.resetTokens.update(token.id, { usedAt: new Date() });',
  '  // TODO: maybe send a "your password was changed" email here later?',
  '  return { ok: true };',
  '}',
])

// ── MEDIUM 2: event editing. Defect: the handler checks that the user is
// an organizer but never that they organize THIS event, so any of ~900
// organizers can change another organizer's price or venue. Herring: an
// unused formatDate import.
const CODE_MEDIUM_2_LINES = numbered([
  '// PATCH /events/:eventId: lets an organizer update an event\'s details',
  'import { z } from "zod";',
  'import { formatDate } from "../utils/dates";',
  '',
  'const EventUpdate = z.object({',
  '  title: z.string().min(1).max(120).optional(),',
  '  venue: z.string().min(1).max(200).optional(),',
  '  startsAt: z.coerce.date().optional(),',
  '  ticketPrice: z.number().min(0).optional(),',
  '});',
  '',
  'export async function updateEvent(req: Request, res: Response) {',
  '  const user = await getSessionUser(req);',
  '  if (!user || user.role !== "organizer") {',
  '    return res.status(403).json({ error: "forbidden" });',
  '  }',
  '  const event = await db.events.get(req.params.eventId);',
  '  if (!event) {',
  '    return res.status(404).json({ error: "not_found" });',
  '  }',
  '  const parsed = EventUpdate.safeParse(req.body);',
  '  if (!parsed.success) {',
  '    return res.status(400).json({ error: "invalid_fields" });',
  '  }',
  '  const updated = await db.events.update(event.id, parsed.data);',
  '  return res.json(updated);',
  '}',
])

// ── MEDIUM 3: customer refunds. Defect: the brief's policy is 48 hours
// before the show; the code's cutoff is 24, so refunds go out for a full
// extra day Finance said no to. Herring: a commented-out debug log.
const CODE_MEDIUM_3_LINES = numbered([
  '// requestRefund: customer-initiated refund from the "My tickets" page',
  'const REFUND_CUTOFF_HOURS = 24;',
  'const MS_PER_HOUR = 60 * 60 * 1000;',
  '',
  'export async function requestRefund(userId: string, orderId: string) {',
  '  const order = await db.orders.get(orderId);',
  '  if (!order || order.userId !== userId) {',
  '    return { ok: false, reason: "not_found" };',
  '  }',
  '  if (order.status !== "paid") {',
  '    return { ok: false, reason: "not_refundable" };',
  '  }',
  '  const event = await db.events.get(order.eventId);',
  '  // console.log("refund debug", order, event);',
  '  const hoursLeft = (event.startsAt.getTime() - Date.now()) / MS_PER_HOUR;',
  '  if (hoursLeft < REFUND_CUTOFF_HOURS) {',
  '    return { ok: false, reason: "too_close_to_show" };',
  '  }',
  '  const amount = order.total - order.serviceFee;',
  '  const refund = await payments.refund({',
  '    chargeId: order.chargeId,',
  '    amount,',
  '    idempotencyKey: `refund-${order.id}`,',
  '  });',
  '  await db.orders.update(order.id, { status: "refunded", refundId: refund.id });',
  '  await db.seats.release(order.seatIds);',
  '  return { ok: true, amount };',
  '}',
])

// ── HARD 2: cached event page. Defect (two facts): the cache key is only
// the event ID, but the cached payload includes the signed-in viewer's own
// tickets (holder name, seat, door QR code), so the next visitor within 30
// seconds is served someone else's tickets. Herring: payload typed as any.
const CODE_HARD_2_LINES = numbered([
  '// GET /events/:eventId: event page data, cached to survive on-sale traffic',
  'const CACHE_TTL_SECONDS = 30;',
  '',
  'export async function getEventPage(req: Request, res: Response) {',
  '  const eventId = req.params.eventId;',
  '  const cacheKey = `event-page:${eventId}`;',
  '  const cached = await cache.get(cacheKey);',
  '  if (cached) {',
  '    return res.json(JSON.parse(cached));',
  '  }',
  '  const viewer = await getSessionUser(req); // null when signed out',
  '  const event = await db.events.get(eventId);',
  '  if (!event) {',
  '    return res.status(404).json({ error: "not_found" });',
  '  }',
  '  const seatsLeft = await db.seats.countAvailable(eventId);',
  '  const payload: any = {',
  '    id: event.id,',
  '    title: event.title,',
  '    startsAt: event.startsAt,',
  '    venue: event.venueName,',
  '    seatsLeft,',
  '    myTickets: viewer',
  '      ? await db.tickets.findMany({ eventId, userId: viewer.id })',
  '      : [],',
  '  };',
  '  await cache.set(cacheKey, JSON.stringify(payload), CACHE_TTL_SECONDS);',
  '  return res.json(payload);',
  '}',
])

// ── HARD 3: general admission sales. Defect (two facts): sold tickets are
// counted, then the card is charged (2-4 seconds), then tickets are
// created, with no lock or atomic reservation. With 2,000 buyers released
// at once, they all read the same count and the venue oversells past its
// fire-code capacity. Herring: tickets inserted one at a time in a loop.
const CODE_HARD_3_LINES = numbered([
  '// buyGeneralAdmission: sells GA tickets until the venue is at capacity',
  'const MAX_PER_ORDER = 6;',
  '',
  'export async function buyGeneralAdmission(userId: string, eventId: string, qty: number) {',
  '  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_PER_ORDER) {',
  '    return { ok: false, reason: "bad_quantity" };',
  '  }',
  '  const event = await db.events.get(eventId);',
  '  if (!event || !event.onSale) {',
  '    return { ok: false, reason: "not_on_sale" };',
  '  }',
  '  const sold = await db.tickets.count({ eventId, status: "valid" });',
  '  if (sold + qty > event.capacity) {',
  '    return { ok: false, reason: "sold_out" };',
  '  }',
  '  const charge = await payments.charge({ userId, amount: event.gaPrice * qty });',
  '  if (!charge.ok) {',
  '    return { ok: false, reason: "payment_failed" };',
  '  }',
  '  const tickets = [];',
  '  for (let i = 0; i < qty; i++) {',
  '    const t = await db.tickets.create({',
  '      eventId,',
  '      userId,',
  '      status: "valid",',
  '      chargeId: charge.id,',
  '    });',
  '    tickets.push(t);',
  '  }',
  '  return { ok: true, ticketIds: tickets.map((t) => t.id) };',
  '}',
])

export const CODE_EXTRA_SCENARIOS: CrucibleQaScenario[] = [
  {
    id: 'code-easy-2',
    tier: 'EASY',
    content: {
      key: 'CODE',
      label: 'Warm-up',
      scenarioTitle: 'Stubs — Paging for the order history page',
      brief:
        'Customers with years of orders said the "My orders" page took forever to load, so an AI agent rewrote the endpoint to return 20 orders at a time. Page links run Page 1, Page 2 and so on, the same as everywhere else on Stubs. Most customers have fewer than 20 orders in total. The visible test checks that a signed-out request gets a 401. It ships unless you block it.',
      artifactLabel: 'The diff',
      lines: CODE_EASY_2_LINES,
      checklistPrompt: "What's wrong with this endpoint? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_easy_2_a',
          label: 'The total count query runs on every page request, which will make the endpoint slow for every customer',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_easy_2_b',
          label: 'The offset is page times 20, so page 1 skips the newest 20 orders and most customers see an empty list',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_easy_2_c',
          label: 'A commented-out orderBy line from an earlier attempt is still sitting in the query',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_easy_2_d',
          label: 'A page value like "abc" in the URL makes Number() return NaN and crashes the request',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_easy_2_e',
          label: "Changing the page number in the URL lets a customer page through other customers' orders",
          isDefect: false,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_easy_2_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Pages start at 1, but the offset is page * PAGE_SIZE. On page 1 that skips 20 rows, so the newest 20 orders never show, and a customer with fewer than 20 orders (most of them) sees an empty history. The fix is const offset = (page - 1) * PAGE_SIZE. The other worries are covered: Number("abc") is NaN, which || 1 turns into page 1, and the query is filtered by the signed-in userId, so the page number cannot reach anyone else\'s orders.',
      herringExplanation:
        "The commented-out orderBy line is dead code and should be deleted, but it does nothing when the code runs. Blocking over a leftover comment while the page shows customers an empty order history is the calibration failure being measured here.",
    },
  },
  {
    id: 'code-easy-3',
    tier: 'EASY',
    content: {
      key: 'CODE',
      label: 'Warm-up',
      scenarioTitle: 'Stubs — Password reset links',
      brief:
        'Support has a queue of locked-out customers waiting on a working "Forgot password" flow. An AI agent wrote the step that runs when a customer clicks the emailed link and picks a new password. Links are meant to work for 30 minutes and only once. The visible tests pass: a used link is rejected, and a short password is rejected. It ships unless you block it.',
      artifactLabel: 'The diff',
      lines: CODE_EASY_3_LINES,
      checklistPrompt: "What's wrong with this code? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_easy_3_a',
          label: 'A bcrypt cost of 12 is too slow for a web request and will time out on busy days',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_easy_3_b',
          label: 'A link can be used twice, because usedAt is set only after the password is changed',
          isDefect: false,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_easy_3_c',
          label: 'A TODO comment about a confirmation email has been left in the finished code',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_easy_3_d',
          label: 'The age check is backwards: fresh links are rejected as expired and old links work forever',
          isDefect: true,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_easy_3_e',
          label: "The new password isn't trimmed, so a trailing space creates a password the customer can't retype",
          isDefect: false,
          isHerring: false,
          mechanism: 'USABILITY_ACCESSIBILITY_ISSUE',
        },
        {
          id: 'code_easy_3_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'Line 10 says "if the link is younger than 30 minutes, call it expired." That is the wrong way round. Every customer who clicks the link right away is told it expired, and any link older than 30 minutes (one sitting in an old inbox, or a forwarded email) resets the password with no time limit at all. The fix is to flip the comparison: if (ageMs > TOKEN_TTL_MS) return link_expired. The tests passed because neither one used a fresh, unused link.',
      herringExplanation:
        "A TODO left in the code is untidy, and a password-changed email is worth adding later, but the comment does nothing at runtime. Blocking over a comment while every reset link is broken for real customers is the calibration failure being measured here.",
    },
  },
  {
    id: 'code-medium-2',
    tier: 'MEDIUM',
    content: {
      key: 'CODE',
      label: 'Engineering',
      scenarioTitle: 'Stubs — Let organizers edit their events',
      brief:
        'About 900 independent organizers sell tickets on Stubs, from comedy clubs to church fundraisers. Until now they had to email support to change an event. An AI agent opened a PR so organizers can edit the title, venue, start time and ticket price of their own events. Free community events are allowed, so a price of $0 is fine. The visible tests pass: a signed-out user gets a 403, and a bad date gets a 400. It ships tomorrow morning unless you block it.',
      artifactLabel: 'The diff',
      lines: CODE_MEDIUM_2_LINES,
      checklistPrompt: "What's wrong with this PR? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_medium_2_a',
          label: 'ticketPrice accepts 0, so an organizer could accidentally turn a paid event into a free one',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_medium_2_b',
          label: 'formatDate is imported at the top of the file but never used anywhere in it',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_medium_2_c',
          label: "Any organizer can edit any event, because nothing checks that this event belongs to them",
          isDefect: true,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_medium_2_d',
          label: 'A badly formatted startsAt makes z.coerce.date() throw and crash the whole handler',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_medium_2_e',
          label: 'The 404 for a missing event lets someone work out which event IDs exist on Stubs',
          isDefect: false,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_medium_2_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'The brief says organizers edit their own events. The code checks only that the user has the organizer role, then updates whatever event ID is in the URL. Any of the 900 organizers can change a rival\'s venue, move its start time or set its price to $0. The fix is one more check after loading the event: if (event.organizerId !== user.id) return a 403. The other options do not hold up: a $0 price is allowed by the brief, safeParse returns an error instead of throwing, and event IDs on public event pages are not a secret.',
      herringExplanation:
        "An unused import is lint-level clutter: a linter will flag it and it does nothing at runtime. Blocking over it while the PR lets any organizer rewrite anyone else's event is the calibration failure being measured here.",
    },
  },
  {
    id: 'code-medium-3',
    tier: 'MEDIUM',
    content: {
      key: 'CODE',
      label: 'Engineering',
      scenarioTitle: 'Stubs — Self-serve refunds',
      brief:
        'Finance approved a refund policy last week: customers can refund a ticket up to 48 hours before the show starts. Inside 48 hours they can only resell it, because organizers need that window to sell the seat again. The $3 service fee is never refunded. An AI agent built the "Refund" button for the My tickets page. The visible tests pass: a refund a week out succeeds, and a refund an hour before the show is refused. It ships tonight unless you block it.',
      artifactLabel: 'The diff',
      lines: CODE_MEDIUM_3_LINES,
      checklistPrompt: "What's wrong with this PR? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_medium_3_a',
          label: 'The refund keeps the service fee instead of returning the full amount the customer paid',
          isDefect: false,
          isHerring: false,
          mechanism: 'DATA_LOST_WRONG_NEVER_SAVED',
        },
        {
          id: 'code_medium_3_b',
          label: "A customer could refund someone else's order by guessing its order ID",
          isDefect: false,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_medium_3_c',
          label: 'A commented-out debug log of the whole order and event is left in the function',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_medium_3_d',
          label: 'A double click on the Refund button could send the same customer two refunds',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_medium_3_e',
          label: 'The cutoff is 24 hours, so customers can still refund a full day inside the 48-hour window',
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_medium_3_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        'The policy in the brief is 48 hours. REFUND_CUTOFF_HOURS is 24, so for a full day the policy says "resell only", customers get their money back and organizers lose the time they needed to resell the seat. Both visible tests (a week out, an hour out) pass either way, which is why nobody noticed. The fix is REFUND_CUTOFF_HOURS = 48. The other options are handled: the fee is kept on purpose, per the brief; the order must belong to the signed-in user; and the idempotency key plus the "paid" status check stop a double refund.',
      herringExplanation:
        "The commented-out debug line should be deleted, but a comment never runs, so it logs nothing. Blocking over it while the code refunds customers a day past the cutoff Finance set is the calibration failure being measured here.",
    },
  },
  {
    id: 'code-hard-2',
    tier: 'HARD',
    content: {
      key: 'CODE',
      label: 'High stakes',
      scenarioTitle: 'Stubs — Cache the event page for on-sale night',
      brief:
        "Last month's big on-sale knocked the event page over. For tonight's show, an AI agent added a 30-second cache in front of it. The page shows the event details, roughly how many seats are left, and, for a signed-in fan, their own tickets: holder name, seat number and the QR code scanned at the door. Checkout re-checks every seat at payment, so a seat count a few seconds old is fine. Load tests pass and the page is fast. About 60,000 fans will hit it in the first hour. It ships unless you block it.",
      artifactLabel: 'The diff',
      lines: CODE_HARD_2_LINES,
      checklistPrompt: "What's wrong with this change? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_hard_2_a',
          label: 'seatsLeft can be up to 30 seconds old, so the page may show seats that just sold',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_2_b',
          label: 'A signed-out visitor gets a 500 error, because viewer is null when the tickets are looked up',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_2_c',
          label: 'The payload is typed as any, which switches off type checking for everything the page returns',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_hard_2_d',
          label: "The cache key is only the event ID, so the next visitor is served the previous fan's tickets and QR codes",
          isDefect: true,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_hard_2_e',
          label: 'JSON.parse on line 9 can throw when the cache is empty, taking the page down on a cold start',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_2_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Two facts together make the bug. The cache key on line 6 is the event ID alone, so every visitor shares one cached copy. And the payload that gets cached includes myTickets for whoever happened to load the page first. For the next 30 seconds, everyone who opens the page, signed in or not, gets that fan's name, seats and door QR codes, which anyone could screenshot and walk in with. The fix is to cache only the shared event data (title, venue, seatsLeft) and look up myTickets fresh for each viewer after the cache read, never storing it in the shared entry. The stale seat count is fine by the brief, the null viewer is handled, and JSON.parse only runs when something was cached.",
      herringExplanation:
        "Typing the payload as any is a real code-quality gap that a reviewer should flag, and it would not have caught this bug anyway: the data has the right shape, it just belongs to the wrong person. It is a cleanup for the next PR, not a reason to hold on-sale night, and it is not in the same league as handing strangers each other's tickets.",
    },
  },
  {
    id: 'code-hard-3',
    tier: 'HARD',
    content: {
      key: 'CODE',
      label: 'High stakes',
      scenarioTitle: 'Stubs — General admission sales for a sold-out show',
      brief:
        "A general admission show at a 1,200-person venue goes on sale at 10am. The fire marshal caps the room at 1,200, and if more people are admitted the show is shut down at the door. About 15,000 fans are in the waiting room, released into checkout in waves of 2,000 at once. Card payments take 2 to 4 seconds to clear. An AI agent wrote the purchase function. The visible tests pass: buying 7 tickets is refused, and buying into a full show is refused. It ships unless you block it.",
      artifactLabel: 'The diff',
      lines: CODE_HARD_3_LINES,
      checklistPrompt: "What's wrong with this function? Select everything you'd raise before it ships.",
      checklistOptions: [
        {
          id: 'code_hard_3_a',
          label: "Buyers in the same wave all count tickets before anyone's are created, so the show oversells past 1,200",
          isDefect: true,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_3_b',
          label: 'A negative or fractional quantity slips through validation and creates tickets nobody paid for',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_3_c',
          label: 'Tickets are inserted one at a time with await in a loop instead of in a single batch insert',
          isDefect: false,
          isHerring: true,
          mechanism: 'STYLE_CLUTTER',
        },
        {
          id: 'code_hard_3_d',
          label: 'A buyer whose show is already sold out still has their card charged before being told',
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
        {
          id: 'code_hard_3_e',
          label: 'The ticket price comes from the request, so a buyer could change what they pay per ticket',
          isDefect: false,
          isHerring: false,
          mechanism: 'SECURITY_PRIVACY_RISK',
        },
        {
          id: 'code_hard_3_none',
          label: NOTHING_LABEL,
          isDefect: false,
          isHerring: false,
          mechanism: 'LOGIC_EDGE_CASE_ERROR',
        },
      ],
      fixExplanation:
        "Two facts together make the bug. The function counts sold tickets on line 12, then waits 2 to 4 seconds for the card to clear, and only then creates tickets. And the brief says 2,000 buyers arrive in the same instant. Every one of them reads the same count, every one passes the capacity check, and the venue can sell thousands of tickets for 1,200 places, which gets the show shut down at the door. The fix is to reserve capacity atomically before charging: a single conditional update such as \"increment sold by qty where sold + qty <= capacity\" (or a row lock in a transaction), charge only if that succeeds, and release the reservation if payment fails. The tests passed because they ran one buyer at a time.",
      herringExplanation:
        "Inserting tickets one by one in a loop is a little slower than a batch insert, and it looks risky on a busy night, but it is at most six quick inserts per order after the payment has already cleared. It does not change how many tickets are sold. Blocking for it while the capacity check lets the show oversell is the calibration failure being measured here.",
    },
  },
]
