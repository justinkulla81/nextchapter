import { afterEach, describe, expect, it, vi } from 'vitest'
import { load } from '@/lib/html/dom'

const h = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('@/lib/http/safe-fetch', () => ({ safeFetch: h.fetch }))
import { fetchArticle } from '@/lib/research/fetch-article'
import { fetchNewsMetadata } from '@/lib/news/metadata'

const PAGE = `<!doctype html><html><head><title> Big &amp; news </title>
<meta property="og:title" content="OG &quot;T&quot;"><style>.x{}</style><noscript>no js</noscript></head>
<body><header><nav><a href="/h">Home</a></nav></header>
<main><article><time datetime="2026-11-30">Nov</time><p>Para one<p>Para two &mdash; <a href="mailto:a@b.co?s=x" title="t">Write</a></article>
<table id="board"><tr><th>WDB Contact Information</th></tr><tr><td>Name</td><td><span class="notranslate">1 Main St<br/>City &amp; ST</span></td></tr></table></main>
<script type="application/ld+json">{"datePublished":"2026-12-02"}</script></body></html>`

describe('html dom helper', () => {
  it('selects by tag, attribute, class, id and descendant selectors in document order', () => {
    const $ = load(PAGE)
    expect($('title').text().trim()).toBe('Big & news')
    expect($('meta[property="og:title"]').attr('content')).toBe('OG "T"')
    expect($('a[href]').map((_, a) => $(a).attr('href'))).toEqual(['/h', 'mailto:a@b.co?s=x'])
    expect($('a[href^="mailto:"]').first().text()).toBe('Write')
    expect($('#board td').eq(1).find('span.notranslate').length).toBe(1)
    expect($('tbody > tr').length).toBe(2) // the HTML parser adds <tbody>, as browsers and cheerio do
    expect($('article time[datetime], time[datetime]').first().attr('datetime')).toBe('2026-11-30')
    expect($('nope').attr('x')).toBeUndefined()
    expect($('nope').html()).toBeNull()
  })

  it('reads text, inner HTML, children, closest, filter and contents', () => {
    const $ = load(PAGE)
    expect($('span.notranslate').html()).toBe('1 Main St<br>City &amp; ST')
    expect($('td').first().closest('table').attr('id')).toBe('board')
    expect($('th').filter((_, th) => $(th).text() === 'WDB Contact Information').length).toBe(1)
    expect($('#board tr').eq(-1).children('td').length).toBe(2)
    expect(JSON.parse($('script[type="application/ld+json"]').first().contents().text())).toEqual({ datePublished: '2026-12-02' })
    expect(load('a &amp; <b>b</b>&nbsp;c').text()).toBe('a & b\u00a0c')
  })

  it('removes and appends nodes', () => {
    const $ = load(PAGE)
    $('a[href^="mailto:"]').each((_, a) => void $(a).append(' (a@b.co)'))
    $('script, style, noscript, header nav').remove()
    const text = $('main').text().replace(/\s+/g, ' ').trim()
    expect(text).toBe('NovPara onePara two — Write (a@b.co) WDB Contact InformationName1 Main StCity & ST') // textContent: no spaces added between elements
    expect($('body').text()).not.toMatch(/Home|datePublished/)
  })

  it('stops each() when the callback returns false', () => {
    const $ = load('<p>1</p><p>2</p><p>3</p>')
    const seen: string[] = []
    $('p').each((_, p) => { seen.push($(p).text()); return seen.length < 2 })
    expect(seen).toEqual(['1', '2'])
  })

  it('parses XML feeds with case-sensitive, namespaced tags and CDATA', () => {
    const $ = load(`<?xml version="1.0"?><rss><channel><item><title><![CDATA[Cuts &amp; <b>more</b>]]></title>
      <link>https://ex.com/a?x=1&amp;y=2</link><News:Image>https://img/x.jpg</News:Image></item></channel></rss>`, { xml: true })
    const item = $('item').first()
    expect(item.children('title').text()).toBe('Cuts &amp; <b>more</b>')
    expect(item.children('link').text()).toBe('https://ex.com/a?x=1&y=2') // <link> is not a void element in XML
    expect(item.children('News\\:Image').text()).toBe('https://img/x.jpg')
    expect(item.children('news\\:image').length).toBe(0)
  })
})

describe('article and metadata extraction', () => {
  afterEach(() => { h.fetch.mockReset(); vi.unstubAllGlobals() })

  it('fetchArticle takes the Open Graph title and image and the body text without scripts', async () => {
    const body = 'Layoffs hit the region this week. '.repeat(20)
    h.fetch.mockResolvedValue(new Response(`<html><head><title>Plain</title><meta property="og:title" content=" The &amp; headline ">
      <meta property="og:image" content="https://ex.com/i.jpg"></head><body><script>var x = 1</script><style>p{}</style>
      <noscript>enable js</noscript><p>${body}</p></body></html>`, { headers: { 'content-type': 'text/html' } }))
    const r = await fetchArticle('https://news.example.com/story')
    expect(r).toMatchObject({ status: 'success', title: 'The & headline', image: 'https://ex.com/i.jpg' })
    expect(r.text).toBe(body.trim())
  })

  it('fetchArticle falls back to <title> when there is no og:title', async () => {
    h.fetch.mockResolvedValue(new Response(`<title> Plain title </title><body>${'text '.repeat(80)}</body>`))
    expect(await fetchArticle('https://news.example.com/story')).toMatchObject({ status: 'success', title: 'Plain title', image: null })
  })

  it('fetchNewsMetadata reads Open Graph tags, decodes doubly escaped text and finds the published date', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(`<html><head><title>Ignored</title>
      <meta property="og:title" content="Workers &amp;#x27;left behind&amp;#x27;">
      <meta name="description" content="A short   blurb.">
      <meta property="og:site_name" content="Example News"></head>
      <body><script type="application/ld+json">{"@type":"NewsArticle","datePublished":"2026-12-02T10:00:00Z"}</script></body></html>`)))
    const m = await fetchNewsMetadata('https://www.example-news.com/2026/12/story')
    expect(m.title).toBe("Workers 'left behind'")
    expect(m.blurb).toBe('A short blurb.')
    expect(m.source).toBe('Example News')
    expect(m.publishedAt?.toISOString()).toBe('2026-12-02T10:00:00.000Z')
  })
})
