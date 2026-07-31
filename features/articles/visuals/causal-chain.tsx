import type { CausalChainData } from '@/features/articles/types'

export function CausalChain({ data }: { data: CausalChainData }) {
  return (
    <ol className="viz-causal">
      {data.steps.map((step, index) => (
        <li className="cc-step" key={`${step.cause}-${index}`}>
          <span className="cc-index">{index + 1}</span>
          <div className="cc-copy">
            <p className="cc-cause">{step.cause}</p>
            <p className="cc-effect">{step.effect}</p>
          </div>
        </li>
      ))}
    </ol>
  )
}
