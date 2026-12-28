import { BuyerPageView } from '@/components/marketing/BuyerPageView'
import { CHAMBERS_PAGE, EDO_PAGE } from '@/lib/marketing/chamber-edo-pages'

// The chamber and economic development buyer pages, as they ship: ?p=chambers (default) or ?p=edo.
export default async function BuyerPagesPreview({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams
  return <BuyerPageView c={p === 'edo' ? EDO_PAGE : CHAMBERS_PAGE} />
}
