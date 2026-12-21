import { NextResponse } from 'next/server'
import { renderPartnerReportPdf } from '@/lib/regions/partner-report-pdf'
import { sampleReport } from '../sample'

// The monthly partner report as a PDF with SAMPLE figures (dev preview only; 404 in production).
export async function GET() {
  if (process.env.NODE_ENV === 'production') return new NextResponse(null, { status: 404 })
  const pdf = await renderPartnerReportPdf(sampleReport())
  return new NextResponse(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' } })
}
