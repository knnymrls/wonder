import type { ConceptMapData } from '@/features/articles/types'

const NODE_H = 26
const GAP = 16 // min space between adjacent node boxes
const MARGIN = 16
const MAX_LABEL_CHARS = 20

function truncate(label: string) {
  return label.length > MAX_LABEL_CHARS
    ? `${label.slice(0, MAX_LABEL_CHARS - 1).trimEnd()}…`
    : label
}

function nodeWidth(label: string) {
  return Math.max(54, Math.min(150, label.length * 6.6 + 22))
}

export function ConceptMap({ data }: { data: ConceptMapData }) {
  const n = data.nodes.length
  if (n === 0) return null

  const placed = data.nodes.map((node) => {
    const label = truncate(node.label)
    return { id: node.id, label, w: nodeWidth(label) }
  })
  const maxW = Math.max(...placed.map((p) => p.w))

  // Radius grows with node count so adjacent boxes never overlap:
  // chord between neighbours = 2R·sin(π/n) must clear the widest box + gap.
  const radius =
    n === 1 ? 0 : Math.max(82, (maxW + GAP) / (2 * Math.sin(Math.PI / n)))

  const W = Math.round(2 * (radius + maxW / 2 + MARGIN))
  const H = Math.round(2 * (radius + NODE_H / 2 + MARGIN))
  const cx = W / 2
  const cy = H / 2

  const pos = new Map<string, { x: number; y: number; w: number; label: string }>()
  placed.forEach((p, i) => {
    if (n === 1) {
      pos.set(p.id, { x: cx, y: cy, w: p.w, label: p.label })
      return
    }
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n
    pos.set(p.id, {
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
      w: p.w,
      label: p.label,
    })
  })

  return (
    <div className="viz-concept">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Concept map">
        {data.edges.map((edge, i) => {
          const a = pos.get(edge.from)
          const b = pos.get(edge.to)
          if (!a || !b) return null
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          const labelW = edge.relation.length * 5 + 8
          return (
            <g key={`e-${i}`}>
              <line className="cm-edge" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />
              <rect
                x={mx - labelW / 2}
                y={my - 8}
                width={labelW}
                height={14}
                rx={3}
                fill="var(--app)"
              />
              <text className="cm-edge-label" x={mx} y={my + 2} textAnchor="middle">
                {edge.relation}
              </text>
            </g>
          )
        })}
        {placed.map((p) => {
          const node = pos.get(p.id)
          if (!node) return null
          return (
            <g key={p.id}>
              <rect
                className="cm-node"
                x={node.x - node.w / 2}
                y={node.y - NODE_H / 2}
                width={node.w}
                height={NODE_H}
                rx={NODE_H / 2}
              />
              <text
                className="cm-node-label"
                x={node.x}
                y={node.y + 4}
                textAnchor="middle"
              >
                {node.label}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}
