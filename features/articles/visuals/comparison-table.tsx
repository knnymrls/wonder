import type { ComparisonTableData } from '@/features/articles/types'

export function ComparisonTable({ data }: { data: ComparisonTableData }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="viz-table">
        <thead>
          <tr>
            <th scope="col" />
            {data.columns.map((column) => (
              <th scope="col" key={column}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {row.cells.map((cell, index) => (
                <td key={`${row.label}-${index}`}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
