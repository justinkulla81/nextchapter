import { ImageResponse } from 'next/og'
import { loadCrucibleProof } from '@/lib/crucible/proof-data'

// The preview card LinkedIn, Slack and iMessage show for a proof page link.
export const alt = 'noexperienceneeded.ai challenge result'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const revalidate = 3600

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const proof = await loadCrucibleProof(slug).catch(() => null)
  const name = proof?.displayName ?? 'noexperienceneeded.ai'
  const top = proof?.skills.filter((s) => s.level != null).slice(0, 4) ?? []
  return new ImageResponse(
    (
      <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', width: '100%', height: '100%', background: '#0D0A14', color: '#F5F3EE', padding: 64 }}>
        <div style={{ display: 'flex', fontSize: 34, fontWeight: 700 }}>
          <span style={{ color: '#C8FF1A' }}>no</span>
          <span style={{ color: 'rgba(245,243,238,0.5)', fontWeight: 400 }}>experience</span>
          <span style={{ color: '#FF2E9A' }}>needed</span>
          <span style={{ color: '#2EE6FF' }}>.ai</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 48 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', fontSize: 30, opacity: 0.8 }}>{proof ? `${name} · ${proof.trackLabel}` : name}</div>
            <div style={{ display: 'flex', fontSize: 180, fontWeight: 800, lineHeight: 1, color: '#C8FF1A' }}>{proof ? proof.score : '—'}</div>
            <div style={{ display: 'flex', fontSize: 40, fontWeight: 700 }}>{proof?.band ?? 'Prove you are hireable'}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginLeft: 'auto', width: 440 }}>
            {top.map((s) => (
              <div key={s.key} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 26 }}>
                  <span>{s.label}</span>
                  <span style={{ fontWeight: 700 }}>{s.level}</span>
                </div>
                <div style={{ display: 'flex', height: 10, background: 'rgba(245,243,238,0.15)', borderRadius: 5 }}>
                  <div style={{ width: `${s.level}%`, background: '#2EE6FF', borderRadius: 5 }} />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, opacity: 0.75 }}>
          <span>{proof?.earnedBadge ? `Verified badge: ${proof.badgeName}` : 'Judgment · AI fluency · Communication · Follow-through'}</span>
          <span>AI allowed. Judgment measured.</span>
        </div>
      </div>
    ),
    size
  )
}
