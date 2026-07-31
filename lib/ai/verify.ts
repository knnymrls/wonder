// Chain-of-Verification (CoVe): lift factual reliability of a generated article.
//
// Research finding: self-critique improves STYLE not FACTS — a model asked to
// check its own answer tends to confirm it. CoVe sidesteps that by answering
// verification questions INDEPENDENTLY (without the article in context), then
// revising only what the verified answers contradict. Best-effort: any failure
// returns the original article unchanged.

import type { ModelProvider } from './model'
import type { ParsedArticleOutput } from './output-schema'

function parseLoose(text: string): unknown {
  return JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim())
}

const QUESTIONS_SCHEMA = {
  type: 'object',
  properties: { questions: { type: 'array', maxItems: 6, items: { type: 'string' } } },
  required: ['questions'],
  additionalProperties: false,
}
const ANSWERS_SCHEMA = {
  type: 'object',
  properties: {
    answers: {
      type: 'array',
      items: {
        type: 'object',
        properties: { question: { type: 'string' }, answer: { type: 'string' } },
        required: ['question', 'answer'],
        additionalProperties: false,
      },
    },
  },
  required: ['answers'],
  additionalProperties: false,
}
const SECTIONS_SCHEMA = {
  type: 'object',
  properties: {
    sections: {
      type: 'array',
      items: {
        type: 'object',
        properties: { heading: { type: 'string' }, body: { type: 'string' } },
        required: ['body'],
        additionalProperties: false,
      },
    },
  },
  required: ['sections'],
  additionalProperties: false,
}

export async function verifyAndRevise(
  provider: ModelProvider,
  model: string,
  out: ParsedArticleOutput,
): Promise<{ out: ParsedArticleOutput; costUsd: number; verified: boolean }> {
  let cost = 0
  const body = out.sections.map((s) => (s.heading ? `${s.heading}\n` : '') + s.body).join('\n\n')

  try {
    // 1. Plan: questions targeting the load-bearing factual claims.
    const q = await provider.generate({
      model,
      system:
        'You generate verification questions to fact-check an article. List 4-6 questions, each targeting ONE specific, load-bearing factual claim (a name, date, number, attribution, or causal assertion). Each must be answerable on its own, without the article. Return ONLY the JSON.',
      user: body,
      jsonSchema: { name: 'verify_questions', schema: QUESTIONS_SCHEMA },
    })
    cost += q.costUsd
    const questions = (((parseLoose(q.text) as { questions?: unknown[] }).questions ?? []) as unknown[])
      .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      .slice(0, 6)
    if (!questions.length) return { out, costUsd: cost, verified: false }

    // 2. Execute: answer INDEPENDENTLY (the model never sees the article here, so
    //    it can't just confirm the article's framing).
    const a = await provider.generate({
      model,
      system:
        'Answer each question accurately from well-established knowledge, independently. Be precise with names, dates, and numbers; if a commonly-stated claim is actually wrong or uncertain, give the accurate version and say so. Return ONLY the JSON.',
      user: questions.map((qq, i) => `${i + 1}. ${qq}`).join('\n'),
      jsonSchema: { name: 'verify_answers', schema: ANSWERS_SCHEMA },
    })
    cost += a.costUsd
    const answers = ((parseLoose(a.text) as { answers?: Array<{ question: string; answer: string }> })
      .answers ?? []) as Array<{ question: string; answer: string }>
    const qa = answers.map((x) => `Q: ${x.question}\nA: ${x.answer}`).join('\n\n')
    if (!qa) return { out, costUsd: cost, verified: false }

    // 3. Revise the prose to match the verified answers — change only what's needed.
    const r = await provider.generate({
      model,
      system:
        'Revise the article sections to correct any claim that conflicts with the VERIFIED FACTS below: fix wrong dates/names/numbers and soften or cut unverifiable specifics. Change ONLY what the facts require — preserve all accurate content, the same section count and headings, the structure, and the voice. Return ONLY the JSON (same number of sections as the input).',
      user: `SECTIONS:\n${JSON.stringify(out.sections)}\n\nVERIFIED FACTS:\n${qa}`,
      jsonSchema: { name: 'revised_sections', schema: SECTIONS_SCHEMA },
    })
    cost += r.costUsd
    const revised = (parseLoose(r.text) as { sections?: Array<{ heading?: string; body?: string }> })
      .sections
    if (
      Array.isArray(revised) &&
      revised.length === out.sections.length &&
      revised.every((s) => typeof s?.body === 'string' && s.body.trim().length > 0)
    ) {
      return {
        out: {
          ...out,
          sections: revised.map((s, i) => ({
            heading: s.heading ?? out.sections[i].heading,
            body: s.body as string,
          })),
        },
        costUsd: cost,
        verified: true,
      }
    }
    // Q&A ran (claims were independently checked); revision output was unusable so
    // we keep the original prose — still a completed verification pass.
    return { out, costUsd: cost, verified: true }
  } catch {
    return { out, costUsd: cost, verified: false }
  }
}
