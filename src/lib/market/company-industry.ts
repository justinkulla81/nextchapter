import 'server-only'
import { z } from 'zod'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { prisma } from '@/lib/prisma'
import { getAnthropicClient } from '@/lib/anthropic'
import { normalizeOrgName } from '@/lib/text/org-name-match'
import { INDUSTRY_BUCKET_NAMES } from '@/lib/constants/industry-buckets'

export interface ResolvedCompanyIndustry {
  bucket: string | null
  source: 'llm' | 'unknown'
}

const industrySchema = z.object({
  // false if this isn't a real/identifiable company name at all — never
  // guess a bucket for something unrecognizable.
  recognized: z.boolean(),
  industryBucket: z.enum(INDUSTRY_BUCKET_NAMES as [string, ...string[]]).nullable(),
  confidence: z.number().min(0).max(1),
  reasoning: z.string(),
})

async function classifyCompanyIndustryViaLLM(
  companyName: string
): Promise<{ industryBucket: string; confidence: number; reasoning: string } | null> {
  try {
    const client = getAnthropicClient()
    const stream = client.messages.stream({
      model: 'claude-sonnet-5',
      max_tokens: 500,
      thinking: { type: 'disabled' },
      output_config: { format: zodOutputFormat(industrySchema), effort: 'low' },
      messages: [
        {
          role: 'user',
          content: `Classify this company's primary industry: "${companyName}".

Choose exactly one from: ${INDUSTRY_BUCKET_NAMES.join(', ')}.

If "${companyName}" isn't a real, identifiable company (e.g. it's a placeholder, a typo, or too vague to identify), set recognized to false and industryBucket to null. Otherwise pick the closest matching bucket, even if approximate.`,
        },
      ],
    })
    const message = await stream.finalMessage()
    const data = message.parsed_output
    if (!data || !data.recognized || !data.industryBucket) return null
    return { industryBucket: data.industryBucket, confidence: data.confidence, reasoning: data.reasoning }
  } catch (error) {
    console.error('Failed to classify company industry for', companyName, error)
    return null
  }
}

const industryGroupSchema = z.object({
  companies: z.array(
    z.object({
      n: z.number().int(),
      recognized: z.boolean(),
      industryBucket: z.enum(INDUSTRY_BUCKET_NAMES as [string, ...string[]]).nullable(),
      confidence: z.number().min(0).max(1),
    })
  ),
})

/** Names per call in classifyIndustryGroup. Tested at 20 (2026-12-31): one name per call spends ~900 tokens of instructions on each. */
export const INDUSTRY_GROUP_SIZE = 20

// One call for up to INDUSTRY_GROUP_SIZE names. Only names it placed are in the result; throws when the call fails.
async function classifyIndustryGroup(names: string[]): Promise<Map<string, { industryBucket: string; confidence: number }>> {
  const message = await getAnthropicClient()
    .messages.stream({
      model: 'claude-sonnet-5',
      max_tokens: 3000,
      thinking: { type: 'disabled' },
      output_config: { format: zodOutputFormat(industryGroupSchema), effort: 'low' },
      messages: [
        {
          role: 'user',
          content: `Classify the primary industry of each company in the numbered list below. Judge each one on its own, from its own name.

Choose exactly one from: ${INDUSTRY_BUCKET_NAMES.join(', ')}.

If a name isn't a real, identifiable company (e.g. it's a placeholder, a typo, or too vague to identify), set recognized to false and industryBucket to null. Otherwise pick the closest matching bucket, even if approximate.

Return one entry per company, with n set to its number in the list.

${names.map((name, i) => `${i + 1}. ${JSON.stringify(name)}`).join('\n')}`,
        },
      ],
    })
    .finalMessage()
  const out = new Map<string, { industryBucket: string; confidence: number }>()
  for (const c of message.parsed_output?.companies ?? []) {
    const name = names[c.n - 1]
    if (name !== undefined && c.recognized && c.industryBucket) out.set(name, { industryBucket: c.industryBucket, confidence: c.confidence })
  }
  return out
}

/**
 * Industries for a group of names (at most INDUSTRY_GROUP_SIZE), for the nightly sweep: the permanent cache first, then one call for
 * the rest. A name missing from the result was not placed; ask resolveCompanyIndustry about it on its own, which
 * places some of the ones a group call leaves blank. Throws when the call fails, so nothing is taken for an answer.
 */
export async function resolveIndustryGroup(names: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  const keyOf = new Map(names.map((name) => [name, normalizeOrgName(name)]))
  const cached = await prisma.companyIndustryLookup.findMany({
    where: { companyNameNormalized: { in: [...new Set(keyOf.values())].filter(Boolean) } },
    select: { companyNameNormalized: true, industryBucket: true },
  })
  const bucketByKey = new Map(cached.map((r) => [r.companyNameNormalized, r.industryBucket]))
  const ask: string[] = []
  for (const [name, key] of keyOf) {
    const bucket = bucketByKey.get(key)
    if (bucket) out.set(name, bucket)
    else if (key) ask.push(name)
  }
  if (ask.length === 0) return out

  const placed = await classifyIndustryGroup(ask)
  await prisma.companyIndustryLookup.createMany({
    data: [...placed].map(([name, c]) => ({
      companyNameNormalized: keyOf.get(name)!,
      companyNameOriginal: name,
      industryBucket: c.industryBucket,
      source: 'llm',
      confidence: c.confidence,
    })),
    skipDuplicates: true,
  })
  for (const [name, c] of placed) out.set(name, c.industryBucket)
  return out
}

// Resolves a company name to one of the app's normalized industry buckets
// (src/lib/constants/industry-buckets.ts): the permanent shared cache first,
// then one Claude call whose result is cached forever so it's never
// re-queried for this company name again platform-wide — see
// CompanyIndustryLookup in prisma/schema.prisma, mirroring the exact same
// pattern resolveCompanySizeBand (company-size.ts) already uses in
// production. Any failure (LLM error, unrecognized company) returns
// { bucket: null }, non-fatal — callers treat null as "no data," never as a
// penalty.
export async function resolveCompanyIndustry(companyName: string): Promise<ResolvedCompanyIndustry> {
  const normalized = normalizeOrgName(companyName)
  if (!normalized) return { bucket: null, source: 'unknown' }

  const cached = await prisma.companyIndustryLookup.findUnique({ where: { companyNameNormalized: normalized } })
  if (cached) return { bucket: cached.industryBucket, source: 'llm' }

  const classified = await classifyCompanyIndustryViaLLM(companyName)
  if (!classified) return { bucket: null, source: 'unknown' }

  const saved = await prisma.companyIndustryLookup.upsert({
    where: { companyNameNormalized: normalized },
    create: {
      companyNameNormalized: normalized,
      companyNameOriginal: companyName,
      industryBucket: classified.industryBucket,
      source: 'llm',
      confidence: classified.confidence,
      llmRawNotes: classified.reasoning,
    },
    update: {},
  })
  return { bucket: saved.industryBucket, source: 'llm' }
}
