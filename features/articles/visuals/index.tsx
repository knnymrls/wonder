import type { ArticleVisual } from '@/features/articles/types'
import { Timeline } from './timeline'
import { ComparisonTable } from './comparison-table'
import { CausalChain } from './causal-chain'
import { ConceptMap } from './concept-map'

const LABELS: Record<ArticleVisual['type'], string> = {
  timeline: 'Timeline',
  comparison_table: 'Comparison',
  causal_chain: 'How it connects',
  concept_map: 'Concept map',
}

function VisualBody({ visual }: { visual: ArticleVisual }) {
  switch (visual.type) {
    case 'timeline':
      return <Timeline data={visual.data} />
    case 'comparison_table':
      return <ComparisonTable data={visual.data} />
    case 'causal_chain':
      return <CausalChain data={visual.data} />
    case 'concept_map':
      return <ConceptMap data={visual.data} />
    default: {
      // Adding a new ArticleVisualType without a renderer is a compile error.
      const _exhaustive: never = visual
      return _exhaustive
    }
  }
}

export function ArticleVisualBlock({ visual }: { visual: ArticleVisual }) {
  return (
    <figure className="viz" style={{ margin: 0 }}>
      <p className="viz-label">{LABELS[visual.type]}</p>
      <VisualBody visual={visual} />
      {visual.caption ? (
        <figcaption className="viz-cap">{visual.caption}</figcaption>
      ) : null}
    </figure>
  )
}
