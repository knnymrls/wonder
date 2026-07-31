import { internalMutation } from './_generated/server'
import type { Doc } from './_generated/dataModel'

type ArticleSeed = Omit<Doc<'articles'>, '_id' | '_creationTime' | 'userId' | 'createdAt' | 'readAt'>

const DAY = 24 * 60 * 60 * 1000

/**
 * Dev seed: one user, a learning profile, and four articles (one per visual
 * type) mirroring the sample fixtures. Internal — run with
 * `npx convex run seed:dev`. Idempotent: clears the dev user's data first.
 */
export const dev = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tokenIdentifier = 'dev-user'

    // Clear prior dev data so re-seeding is idempotent.
    const existing = await ctx.db
      .query('users')
      .withIndex('by_tokenIdentifier', (q) =>
        q.eq('tokenIdentifier', tokenIdentifier),
      )
      .unique()
    if (existing) {
      const articles = await ctx.db
        .query('articles')
        .withIndex('by_userId_and_createdAt', (q) => q.eq('userId', existing._id))
        .take(100)
      for (const article of articles) await ctx.db.delete('articles', article._id)

      const feedback = await ctx.db
        .query('feedback')
        .withIndex('by_userId_and_articleId', (q) => q.eq('userId', existing._id))
        .take(100)
      for (const row of feedback) await ctx.db.delete('feedback', row._id)

      const profile = await ctx.db
        .query('learningProfiles')
        .withIndex('by_userId', (q) => q.eq('userId', existing._id))
        .unique()
      if (profile) await ctx.db.delete('learningProfiles', profile._id)

      await ctx.db.delete('users', existing._id)
    }

    const userId = await ctx.db.insert('users', {
      tokenIdentifier,
      email: 'dev@joinfindu.com',
      timezone: 'America/Chicago',
    })

    await ctx.db.insert('learningProfiles', {
      userId,
      interests: ['AI agents', 'Architecture', 'Ancient history', 'Psychology'],
      avoidTopics: ['Sports', 'Celebrity news'],
      depthPreference: 'balanced',
      curiosityMode: 'adjacent',
      deliveryTime: '07:00',
      emailEnabled: true,
      smsEnabled: false,
    })

    const now = Date.now()
    // [article, daysAgo, read?] — newest (railways) is today + unread.
    const seeds: Array<[ArticleSeed, number, boolean]> = [
      [spiceRoutes, 3, true],
      [brutalism, 2, true],
      [aiAgents, 1, true],
      [kenyaRailways, 0, false],
    ]
    for (const [article, daysAgo, read] of seeds) {
      const createdAt = now - daysAgo * DAY
      await ctx.db.insert('articles', {
        ...article,
        userId,
        createdAt,
        readAt: read ? createdAt + 60_000 : undefined,
      })
    }

    return { userId }
  },
})

/** Wipe all app data. Internal dev helper — `npx convex run seed:clear`. */
export const clear = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tables = [
      'feedback',
      'articles',
      'learningProfiles',
      'previewSessions',
      'deliveries',
      'subscriptions',
      'users',
    ] as const
    for (const table of tables) {
      let batch = await ctx.db.query(table).take(200)
      while (batch.length > 0) {
        for (const row of batch) await ctx.db.delete(table, row._id)
        batch = await ctx.db.query(table).take(200)
      }
    }
  },
})

const spiceRoutes: ArticleSeed = {
  source: 'daily',
  title: 'The Economics of Ancient Spice Routes',
  subtitle: 'Pepper moved empires before it ever moved a dinner plate.',
  topic: 'Ancient spice trade',
  tags: ['History', 'Economics'],
  readingTimeMinutes: 6,
  cover: { imageCategory: 'history' },
  sections: [
    {
      body: 'A spice route was never just a road. It was a chain of middlemen, each adding markup and secrecy, so that by the time pepper reached Rome no one knew — or would say — where it actually came from. Mystery was part of the price.',
    },
  ],
  visual: {
    type: 'concept_map',
    data: {
      nodes: [
        { id: 'source', label: 'Growers' },
        { id: 'broker', label: 'Brokers' },
        { id: 'port', label: 'Ports' },
        { id: 'market', label: 'Rome' },
      ],
      edges: [
        { from: 'source', to: 'broker', relation: 'sells to' },
        { from: 'broker', to: 'port', relation: 'ships via' },
        { from: 'port', to: 'market', relation: 'supplies' },
        { from: 'broker', to: 'market', relation: 'hides origin' },
      ],
    },
  },
  takeaways: [
    'Secrecy about supply was itself a tradable asset.',
    'Every middleman is a markup and a story.',
    'Scarcity is often manufactured upstream, not discovered downstream.',
  ],
  conversationSpark:
    'What do you buy today whose true origin is deliberately kept vague?',
  threads: [],
}

const brutalism: ArticleSeed = {
  source: 'daily',
  title: 'Why Brutalist Buildings Feel Honest',
  subtitle: 'Exposed concrete is an argument about what a building should hide.',
  topic: 'Brutalist architecture',
  tags: ['Architecture', 'Design'],
  readingTimeMinutes: 5,
  cover: { imageCategory: 'design' },
  sections: [
    {
      body: 'Brutalism shows you its structure: the concrete that holds the building up is the same concrete you see. Nothing is dressed up. That refusal to decorate is exactly why people find it either bracingly honest or coldly hostile.',
    },
  ],
  visual: {
    type: 'comparison_table',
    data: {
      columns: ['Brutalism', 'Classical'],
      rows: [
        { label: 'Material', cells: ['Exposed concrete', 'Clad / faced stone'] },
        { label: 'Ornament', cells: ['None', 'Central'] },
        { label: 'Honesty', cells: ['Structure shown', 'Structure hidden'] },
      ],
    },
  },
  takeaways: [
    'Showing structure is itself a style choice, not the absence of one.',
    'Honesty and hostility can be the same design decision.',
    'What a building hides tells you what its era valued.',
  ],
  conversationSpark:
    'Would you rather a thing show its seams or hide them — and what does that say about you?',
  threads: [],
}

const aiAgents: ArticleSeed = {
  source: 'daily',
  title: 'How AI Agents Quietly Became Middle Managers',
  subtitle:
    'The interesting failure mode of agents looks a lot like the failure mode of bureaucracy.',
  topic: 'AI agents',
  tags: ['AI', 'Work'],
  readingTimeMinutes: 4,
  cover: { imageCategory: 'ai' },
  sections: [
    {
      body: 'An agent that plans, delegates to sub-agents, and reconciles their output is doing the same job as a manager. And it inherits the same problems: lost context between handoffs, goals that drift at each layer, and confident summaries that paper over what was actually lost.',
    },
  ],
  visual: {
    type: 'causal_chain',
    data: {
      steps: [
        { cause: 'Task split across sub-agents', effect: 'Context fragments' },
        { cause: 'Each layer summarizes', effect: 'Detail is lost' },
        { cause: 'Summaries look confident', effect: 'Errors compound silently' },
      ],
    },
  },
  takeaways: [
    'Delegation moves the bottleneck; it does not remove it.',
    'Every summary is a lossy compression of intent.',
    'Bureaucracies and agent swarms fail for the same structural reason.',
  ],
  conversationSpark:
    'Where in your own work does a summary hide more than it reveals?',
  threads: [
    {
      label: 'What makes some handoffs lossless?',
      seedPrompt: 'Information theory of delegation and context handoff',
    },
  ],
}

const kenyaRailways: ArticleSeed = {
  source: 'daily',
  title: "How Colonial Railways in Kenya Still Shape the Country's Economy",
  subtitle:
    'A line drawn for empire over a century ago still decides which towns grow and which get left behind.',
  angle:
    'The railway was built to extract, not to serve — and that original purpose is fossilized into the map today.',
  topic: 'Colonial railways in Kenya',
  tags: ['History', 'Infrastructure'],
  readingTimeMinutes: 5,
  cover: { imageCategory: 'history' },
  sections: [
    {
      body: 'In the 1890s the British built a railway from Mombasa to Lake Victoria. It was a financial gamble so steep the press nicknamed it the "Lunatic Express." The route wasn\'t chosen for the people who lived there — it was chosen to move goods to a port.',
    },
    {
      body: "Wherever the line stopped, a town formed. Nairobi itself began as a railway depot in a swamp. More than a century later, those depot towns are still the country's commercial centers, and the regions the line skipped are still trying to catch up.",
    },
  ],
  visual: {
    type: 'timeline',
    caption: 'Dates anchored to Wikidata, as of 2026.',
    data: {
      events: [
        { date: '1896', label: 'Construction begins at Mombasa' },
        { date: '1899', label: 'Railhead reaches a swamp — Nairobi is founded' },
        { date: '1901', label: 'Line completed to Lake Victoria' },
        { date: 'Today', label: 'Depot towns remain economic hubs' },
      ],
    },
  },
  takeaways: [
    'Infrastructure built for extraction outlives the empire that built it.',
    'Nairobi exists because a railway happened to stop there.',
    'Geography of opportunity is often inherited, not chosen.',
  ],
  conversationSpark:
    'What piece of infrastructure near you was built for a reason that no longer exists — and still shapes how the place works?',
  threads: [
    {
      label: 'Why was the railway called the "Lunatic Express"?',
      seedPrompt: 'The financing and political controversy behind the Uganda Railway',
    },
    {
      label: 'How do other countries carry colonial infrastructure today?',
      seedPrompt: 'Comparative legacy of colonial rail and road networks',
    },
  ],
}
