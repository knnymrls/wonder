import Link from 'next/link'

/**
 * Persistent conversion CTA shown ONLY on the first/preview article — fixed to
 * the bottom of the viewport so it follows the reader the whole way down.
 * Never rendered for logged-in daily articles.
 */
export function PreviewCtaPill() {
  return (
    <div className="wa-pill-wrap">
      <div className="wa-pill">
        <span className="wa-pill-text">A new wonder every morning</span>
        <Link className="wa-pill-btn" href="/sign-up">
          Create free account
        </Link>
      </div>
    </div>
  )
}
