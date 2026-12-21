import 'server-only'

// The "Needs you" filter's setup line in the "What's happening" feed: how many standing setup to-dos the organization has left,
// and where they are. The setup to-do list is another build (the program builder wizard's `listSetupTodos(orgId)`); it was not
// on main when the feed shipped. When it lands, return its open count and its page here, for example:
//   const todos = await listSetupTodos(institutionId)
//   const open = todos.filter((t) => !t.done && !t.dismissed).length
//   return open ? { count: open, href: '/admin/setup' } : null
// The href is a path inside the org portal (the portal base is added by the feed). Null hides the line.
export async function setupTodoSummary(institutionId: string): Promise<{ count: number; href: string } | null> {
  void institutionId
  return null
}
