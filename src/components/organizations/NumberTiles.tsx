/** Live counts on a public page: a big number, what it counts, one line of detail. Three to a row. */
export function NumberTiles({ tiles }: { tiles: { value: string; label: string; detail?: string }[] }) {
  return (
    <ul className="grid gap-8 text-center sm:grid-cols-3">
      {tiles.map((t) => (
        <li key={t.label}>
          <p className="font-display text-4xl font-semibold tracking-tight text-brand">{t.value}</p>
          <p className="mt-1 font-semibold text-ink">{t.label}</p>
          {t.detail && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{t.detail}</p>}
        </li>
      ))}
    </ul>
  )
}
