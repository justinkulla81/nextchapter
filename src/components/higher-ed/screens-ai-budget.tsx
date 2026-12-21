// Unused since 2026-12-21 (owner decision): the org portal's Admin › "Budget and usage" tab is gone; organizations no longer
// see or choose their AI budget. Nothing imports this file; it and AiBudgetChoice.tsx can be deleted. The budget is internal:
// src/lib/ai-spend/org-pool.ts and https://launchyournextchapter.com/support/admin/ai-spend.

export function AdminAiBudget() {
  return <p className="text-sm text-muted-foreground">AI help is included for normal use, under fair use.</p>
}
