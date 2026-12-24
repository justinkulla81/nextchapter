'use client'

import { useMemo, useSyncExternalStore } from 'react'
import { regionBySlug } from '@/lib/regions/regions'

// Which region board this tab came from, so a job opened from the board (or from a share link, ?board=<slug>) shows the board's one
// sign-up in place of the job page's own save and alert asks. Kept in sessionStorage (this tab only), never sent anywhere. And the
// person's own referral tag after they sign up, in localStorage, so the share links on job pages credit them.

const ARRIVAL_KEY = 'nc_region_board_v1'
const TAG_KEY = 'nc_ref_tag_v1'
const TAG_EVENT = 'nc-ref-tag'

export interface RegionArrival {
  region: string
  /** The board's filters when the job was opened (query string, no "?"), and in words. */
  query: string
  label: string
}

export function markRegionArrival(a: RegionArrival) {
  try {
    sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify(a))
  } catch {}
}

function arrivalSnapshot(): string {
  try {
    const board = new URLSearchParams(window.location.search).get('board')
    if (board && regionBySlug(board)) return JSON.stringify({ region: board, query: '', label: '' })
    return sessionStorage.getItem(ARRIVAL_KEY) ?? ''
  } catch {
    return ''
  }
}

const noSubscribe = () => () => {}

/** True when this tab came from a region board (the job page's own exit prompt then stays out: the board's sign-up is the ask). */
export const cameFromRegionBoard = () => typeof window !== 'undefined' && !!arrivalSnapshot()

/** The region board this tab came from, or null (and null on the server and the first paint). */
export function useRegionArrival(): RegionArrival | null {
  const raw = useSyncExternalStore(noSubscribe, arrivalSnapshot, () => '')
  return useMemo(() => {
    if (!raw) return null
    try {
      const a = JSON.parse(raw) as RegionArrival
      return a && typeof a.region === 'string' && regionBySlug(a.region) ? { region: a.region, query: typeof a.query === 'string' ? a.query : '', label: typeof a.label === 'string' ? a.label : '' } : null
    } catch {
      return null
    }
  }, [raw])
}

export function keepRefTag(region: string, tag: string | null) {
  if (!tag) return
  try {
    const all = JSON.parse(localStorage.getItem(TAG_KEY) ?? '{}') as Record<string, string>
    localStorage.setItem(TAG_KEY, JSON.stringify({ ...all, [region]: tag }))
    window.dispatchEvent(new Event(TAG_EVENT))
  } catch {}
}

function tagSnapshot(): string {
  try {
    return localStorage.getItem(TAG_KEY) ?? ''
  } catch {
    return ''
  }
}

function subscribeTag(cb: () => void) {
  window.addEventListener(TAG_EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(TAG_EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

/** This browser's own referral tag for a region (set after its sign-up), or null. */
export function useRefTag(region: string | null): string | null {
  const raw = useSyncExternalStore(subscribeTag, tagSnapshot, () => '')
  return useMemo(() => {
    if (!raw || !region) return null
    try {
      const t = (JSON.parse(raw) as Record<string, string>)[region]
      return typeof t === 'string' ? t : null
    } catch {
      return null
    }
  }, [raw, region])
}
