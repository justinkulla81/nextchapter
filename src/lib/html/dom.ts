// A small HTML/XML query helper: the few cheerio calls this app used, over the same parsers cheerio used (parse5 for HTML,
// htmlparser2 for XML) and css-select for selectors. Replaced cheerio 1.2.0 (2026-12), whose pinned domutils 3 carried two high
// advisories with no cheerio release on a fixed version. Same semantics as cheerio for every method here: `.text()` is the
// DOM's textContent, `.find()` searches descendants, results come in document order.
import { selectAll, is } from 'css-select'
import { parse, parseFragment, serialize } from 'parse5'
import { adapter } from 'parse5-htmlparser2-tree-adapter'
import { parseDocument } from 'htmlparser2'
import { appendChild, removeElement, textContent } from 'domutils'
import { isTag, hasChildren, type AnyNode, type Element, type Document } from 'domhandler'

export type { AnyNode, Element }

type Options = { xmlMode: boolean }

export class Selection {
  constructor(readonly nodes: AnyNode[], private readonly opts: Options) {}

  get length() { return this.nodes.length }

  private make(nodes: AnyNode[]) { return new Selection(nodes, this.opts) }

  private elements() { return this.nodes.filter(isTag) }

  toArray(): Element[] { return this.elements() }

  first() { return this.make(this.nodes.slice(0, 1)) }

  eq(i: number) {
    const n = this.nodes[i < 0 ? this.nodes.length + i : i]
    return this.make(n ? [n] : [])
  }

  /** Descendants matching the selector, in document order. */
  find(selector: string) {
    const children = this.nodes.flatMap((n) => (hasChildren(n) ? n.children : [])).filter(isTag)
    return this.make(children.length ? selectAll(selector, children, this.opts) : [])
  }

  /** Element children, optionally only those matching the selector. */
  children(selector?: string) {
    const kids = this.nodes.flatMap((n) => (hasChildren(n) ? n.children : [])).filter(isTag)
    return this.make(selector ? kids.filter((k) => is(k, selector, this.opts)) : kids)
  }

  /** Every child node, text included. */
  contents() { return this.make(this.nodes.flatMap((n) => (hasChildren(n) ? n.children : []))) }

  /** Each element's nearest self-or-ancestor matching the selector. */
  closest(selector: string) {
    const out: AnyNode[] = []
    for (const n of this.nodes) {
      for (let cur: AnyNode | null = n; cur; cur = cur.parent) {
        if (isTag(cur) && is(cur, selector, this.opts)) {
          if (!out.includes(cur)) out.push(cur)
          break
        }
      }
    }
    return this.make(out)
  }

  filter(fn: (i: number, el: Element) => unknown) {
    return this.make(this.nodes.filter((n, i) => isTag(n) && fn(i, n)))
  }

  /** Calls fn for each element; returning false stops the loop. */
  each(fn: (i: number, el: Element) => unknown) {
    const els = this.elements()
    for (let i = 0; i < els.length; i++) if (fn(i, els[i]) === false) break
    return this
  }

  /** Results of fn for each element, skipping null and undefined. */
  map<T>(fn: (i: number, el: Element) => T | null | undefined): T[] {
    const out: T[] = []
    this.elements().forEach((el, i) => {
      const v = fn(i, el)
      if (v != null) out.push(v)
    })
    return out
  }

  text() { return textContent(this.nodes) }

  attr(name: string): string | undefined {
    const n = this.nodes[0]
    return n && isTag(n) ? n.attribs[name] : undefined
  }

  /** Inner HTML of the first element, or null when there is none. */
  html(): string | null {
    const n = this.nodes[0]
    if (!n || !hasChildren(n)) return null
    return serialize(n as Element, { treeAdapter: adapter })
  }

  remove() {
    for (const n of this.nodes) removeElement(n as Element)
    return this
  }

  /** Appends the HTML (or plain text) to each element. */
  append(html: string) {
    for (const n of this.nodes) {
      if (!isTag(n)) continue
      const frag = parseFragment(html, { treeAdapter: adapter })
      for (const child of [...frag.children]) appendChild(n, child)
    }
    return this
  }
}

export type Dom = ((target: string | AnyNode | AnyNode[]) => Selection) & {
  /** textContent of the whole document. */
  text(): string
  root(): Selection
}

/** Parses HTML (or XML with `{ xml: true }`) and returns a `$` that selects from the document, like cheerio's load. */
export function load(content: string, { xml = false }: { xml?: boolean } = {}): Dom {
  const opts: Options = { xmlMode: xml }
  const doc: Document = xml ? parseDocument(content, { xmlMode: true }) : (parse(content, { treeAdapter: adapter }) as Document)
  const root = new Selection([doc], opts)
  const $ = ((target: string | AnyNode | AnyNode[]) =>
    typeof target === 'string' ? root.find(target) : new Selection(Array.isArray(target) ? target : [target], opts)) as Dom
  $.text = () => root.text()
  $.root = () => root
  return $
}
