import { ImageResponse } from 'next/og'

// The badge image (PNG) referenced by the Open Badges records.
export const dynamic = 'force-static'

export function GET() {
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', background: '#0D0A14', borderRadius: 200, border: '16px solid #C8FF1A', color: '#F5F3EE' }}>
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 700 }}>
          <span style={{ color: '#C8FF1A' }}>no</span>
          <span style={{ color: 'rgba(245,243,238,0.55)', fontWeight: 400 }}>experience</span>
        </div>
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 700 }}>
          <span style={{ color: '#FF2E9A' }}>needed</span>
          <span style={{ color: '#2EE6FF' }}>.ai</span>
        </div>
        <div style={{ display: 'flex', marginTop: 24, fontSize: 40, fontWeight: 800 }}>AI JUDGMENT</div>
        <div style={{ display: 'flex', marginTop: 6, fontSize: 24, opacity: 0.8 }}>Verified work sample</div>
      </div>
    ),
    { width: 400, height: 400 }
  )
}
