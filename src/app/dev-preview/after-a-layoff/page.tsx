import { AfterLayoffStart } from '@/components/marketing/AfterLayoffStart'
import { unemploymentStates } from '@/lib/marketing/unemployment-start'

/** The top of /after-a-layoff: the plain page, and one opened from a link that names a company. */
export default function Page() {
  return (
    <div className="theme-redesign bg-white text-ink">
      <section className="bg-tint-sky py-16"><AfterLayoffStart states={unemploymentStates()} company={null} utmSource={null} /></section>
      <section className="mt-10 bg-tint-sky py-16"><AfterLayoffStart states={unemploymentStates()} company={{ name: 'Example Software', key: 'example software' }} utmSource={null} /></section>
    </div>
  )
}
