import { describe, expect, it } from 'vitest'
import { canOfferGoogleConnect, GOOGLE_REVIEW_EMAIL, isGoogleConnectOn } from './connect-switch'

describe('isGoogleConnectOn', () => {
  it('is off unless explicitly on', () => {
    expect(isGoogleConnectOn({})).toBe(false)
    expect(isGoogleConnectOn({ GOOGLE_CONNECT_ENABLED: '' })).toBe(false)
    expect(isGoogleConnectOn({ GOOGLE_CONNECT_ENABLED: 'off' })).toBe(false)
    expect(isGoogleConnectOn({ GOOGLE_CONNECT_ENABLED: 'true' })).toBe(false)
  })
  it('is on for "on" in any case, with spaces', () => {
    expect(isGoogleConnectOn({ GOOGLE_CONNECT_ENABLED: 'on' })).toBe(true)
    expect(isGoogleConnectOn({ GOOGLE_CONNECT_ENABLED: ' ON ' })).toBe(true)
  })
})

describe('canOfferGoogleConnect', () => {
  it('while off, offers it to the Google reviewer login only', () => {
    expect(canOfferGoogleConnect(GOOGLE_REVIEW_EMAIL, {})).toBe(true)
    expect(canOfferGoogleConnect(' Google-Reviewer@Example.com ', {})).toBe(true)
    expect(canOfferGoogleConnect('someone@example.com', {})).toBe(false)
    expect(canOfferGoogleConnect(null, {})).toBe(false)
  })
  it('while on, offers it to everyone', () => {
    expect(canOfferGoogleConnect('someone@example.com', { GOOGLE_CONNECT_ENABLED: 'on' })).toBe(true)
  })
})
