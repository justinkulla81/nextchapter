import 'server-only'

// Production deploys go out in a batch twice a day (scripts/vercel-ignore-build.sh), so a page merged into main is a 404 on the
// live site for up to 12 hours. Before a 404 alert is emailed, this asks GitHub (the repository is public, so no token) whether
// main holds an undeployed change that could add the page. If so the alert is held and checked again after the next deploy.

const REPO = `${process.env.VERCEL_GIT_REPO_OWNER || 'justinkulla81'}/${process.env.VERCEL_GIT_REPO_SLUG || 'nextchapter'}`
const GH = 'https://api.github.com'
// GitHub caps a compare at 300 files; a longer list may hide the page, so it holds.
const COMPARE_FILE_CAP = 300

const ROUTE_FILE = /^src\/app\/(.+\/)?(page|route)\.(tsx?|jsx?)$/
const TEST_FILE = /(^src\/test\/|\.test\.tsx?$)/
// Files whose change can turn a 404 into a redirect or a page anywhere on the site.
const SITE_WIDE = new Set(['next.config.ts', 'src/proxy.ts'])

/** The address pattern a route file serves: src/app/rankings/(x)/[slug]/page.tsx → ^/rankings/[^/]+$ */
export function routePattern(file: string): RegExp | null {
  const m = file.match(ROUTE_FILE)
  if (!m) return null
  const segs = (m[1] ?? '').split('/').filter(Boolean)
  if (segs.some((s) => s.startsWith('_'))) return null
  let re = ''
  for (const s of segs) {
    if (/^\(.*\)$/.test(s) || s.startsWith('@')) continue
    if (/^\[\[\.\.\..+\]\]$/.test(s)) re += '(?:/.*)?'
    else if (/^\[\.\.\..+\]$/.test(s)) re += '/.+'
    else if (/^\[.+\]$/.test(s)) re += '/[^/]+'
    else re += '/' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${re || '/'}$`)
}

const isDynamic = (file: string) => /\/\[/.test(file)

async function gh<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${GH}${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'nextchapter-404-alert' },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

type Compare = { ahead_by: number; files?: { filename: string; status: string }[] }

/**
 * Why a 404 at `path` should wait for the next deploy, or null to email now. Decides from what main changed since the live
 * deployment: a new or changed page that serves the address, a redirect or proxy change, or (for an address an existing
 * dynamic route serves, like /rankings/places/<slug>) any change to the app's code, since the slug list lives in code.
 * Any failure to ask GitHub answers null: an alert is never lost because GitHub was down.
 */
export async function waitsForDeploy(path: string, deployedSha = process.env.VERCEL_GIT_COMMIT_SHA): Promise<string | null> {
  if (!deployedSha) return null
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path
  const cmp = await gh<Compare>(`/repos/${REPO}/compare/${deployedSha}...main`)
  if (!cmp || cmp.ahead_by === 0) return null
  return decide(clean, (cmp.files ?? []).map((f) => f.filename), () => mainAppFiles())
}

/** The rule on its own, for tests: changed files of the undeployed commits, and (lazily) every file under src/app on main. */
export async function decide(path: string, changed: string[], appFiles: () => Promise<string[] | null>): Promise<string | null> {
  if (changed.length >= COMPARE_FILE_CAP) return 'main has more undeployed changes than GitHub lists'
  if (changed.some((f) => SITE_WIDE.has(f))) return 'main changes redirects or the proxy'
  if (changed.some((f) => routePattern(f)?.test(path))) return 'main adds or changes the page for this address'
  if (!changed.some((f) => f.startsWith('src/') && !TEST_FILE.test(f))) return null
  const files = await appFiles()
  if (files?.some((f) => isDynamic(f) && routePattern(f)?.test(path))) return 'main changes the code behind this page type'
  return null
}

let treeMemo: { at: number; files: string[] } | null = null

async function mainAppFiles(): Promise<string[] | null> {
  if (treeMemo && Date.now() - treeMemo.at < 10 * 60_000) return treeMemo.files
  const src = await gh<{ name: string; sha: string; type: string }[]>(`/repos/${REPO}/contents/src?ref=main`)
  const app = src?.find((e) => e.name === 'app' && e.type === 'dir')
  if (!app) return null
  const tree = await gh<{ tree: { path: string; type: string }[] }>(`/repos/${REPO}/git/trees/${app.sha}?recursive=1`)
  if (!tree) return null
  const files = tree.tree.filter((e) => e.type === 'blob').map((e) => `src/app/${e.path}`).filter((f) => ROUTE_FILE.test(f))
  treeMemo = { at: Date.now(), files }
  return files
}
