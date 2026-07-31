import type { GeneratedArticle } from '@/features/articles/types'

/**
 * A topic-shaped draft article. The generation animation forms its title while
 * the real wonder generates, and demo mode (?demo=1) reveals it so the full flow
 * is viewable without calling the paid pipeline. In production the same fields
 * come from the real generated wonder.
 */

function clean(topic: string): string {
  const t = topic.trim().replace(/\s+/g, ' ').replace(/[?.!]+$/, '')
  return t || 'the world around you'
}

function lower(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1)
}

const TITLE_TEMPLATES = [
  (t: string) => `The hidden order behind ${lower(t)}`,
  (t: string) => `What ${lower(t)} is really about`,
  (t: string) => `Why ${lower(t)} isn’t what it seems`,
  (t: string) => `The surprising logic of ${lower(t)}`,
]

export function buildDraftArticle(topic: string): GeneratedArticle {
  const t = clean(topic)
  const lt = lower(t)
  // Deterministic pick (no Math.random — keeps SSR/hydration stable).
  const title = TITLE_TEMPLATES[t.length % TITLE_TEMPLATES.length](t)

  return {
    id: 'draft',
    topic: t,
    title,
    subtitle: `What looks like chance in ${lt} is usually a pattern nobody pointed out to you.`,
    angle: `The surprising part of ${lt} isn’t the thing itself — it’s the system quietly shaping it.`,
    tags: ['Your wonder'],
    readingTimeMinutes: 4,
    cover: { imageCategory: 'science', alt: '' },
    sections: [
      {
        body: `Most people meet ${lt} as a single fact and move on. Pull one thread, though, and it opens into something bigger — a chain of small causes quietly deciding how it actually works.`,
      },
      {
        body: `Once you see that pattern you can’t unsee it. The same shape turns up in places that seem unrelated, which is exactly what makes ${lt} worth a few real minutes of your attention.`,
      },
    ],
    visual: {
      type: 'causal_chain',
      data: {
        steps: [
          { cause: `A small detail of ${lt}`, effect: 'sets the starting conditions' },
          { cause: 'Those conditions compound', effect: 'into a pattern' },
          { cause: 'The pattern repeats', effect: 'far beyond where it began' },
        ],
      },
    },
    takeaways: [
      `${t} makes more sense as a system than as a single fact.`,
      'Small starting conditions tend to outlive whatever caused them.',
      'The interesting part is usually one layer beneath the obvious one.',
    ],
    conversationSpark: `What’s something about ${lt} you assumed was random that might actually be a pattern?`,
    threads: [],
    createdAt: Date.now(),
  }
}
