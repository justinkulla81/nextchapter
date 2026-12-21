import 'server-only'
import { listSetupTodos } from '@/lib/workforce/program-builder-data'

// The "Needs you" filter's setup line in the "What's happening" feed: how many standing setup to-dos the organization has left
// (the program builder's list, src/lib/workforce/program-builder-data.ts: open, not done, not dismissed), and where they are:
// Admin › Overview, where the builder and its to-do list live. The href is a path inside the org portal (the portal base is
// added by the feed). Null hides the line. listSetupTodos is fail-soft (an empty list on any error) and is empty for colleges.
// Data use: the same stored figures and bounded reads as opening Admin › Overview, once per view of the feed page.
export async function setupTodoSummary(institutionId: string): Promise<{ count: number; href: string } | null> {
  const todos = await listSetupTodos(institutionId)
  return todos.length ? { count: todos.length, href: '/admin' } : null
}
