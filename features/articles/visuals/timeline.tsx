import type { TimelineData } from '@/features/articles/types'

export function Timeline({ data }: { data: TimelineData }) {
  return (
    <ul className="viz-timeline" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {data.events.map((event, index) => (
        <li key={`${event.date}-${index}`}>
          <span className="tl-year">{event.date}</span>
          <span className="tl-rail">
            <span className="tl-dot" aria-hidden="true" />
          </span>
          <div>
            <p className="body" style={{ margin: 0, fontWeight: 550 }}>
              {event.label}
            </p>
            {event.detail ? (
              <p className="meta" style={{ marginTop: 2 }}>
                {event.detail}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  )
}
