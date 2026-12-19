'use client'

// The public box's email offers (job alert for this page, the first-week plan) sit behind "Not ready?", and almost nobody opens
// it (the box got 1 click in 28 days to 2026-12-19). Test (started 2026-12-19, docs/growth-plan-2026-12.md §2): 'open' shows them
// open under the button from the start; 'closed' is today's box. One box and one button either way, so the page still makes one
// ask. A 50/50 coin flip kept in localStorage; the arm is registered as a PostHog super property (box_extras_arm), so every
// capture event after it (job_alert, journey email, pull_cta_clicked) can be split by arm.
export type BoxExtrasArm = 'closed' | 'open'

const KEY = 'nc_box_extras_v1'

export function pickBoxExtrasArm(): BoxExtrasArm {
  try {
    const saved = window.localStorage.getItem(KEY)
    if (saved === 'closed' || saved === 'open') return saved
    const arm: BoxExtrasArm = Math.random() < 0.5 ? 'closed' : 'open'
    window.localStorage.setItem(KEY, arm)
    return arm
  } catch {
    return 'closed'
  }
}
