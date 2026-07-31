import Link from 'next/link'
import { Show, SignInButton, UserButton } from '@clerk/nextjs'

export function SiteHeader() {
  return (
    <header className="site-header">
      <div className="container">
        <Link href="/" className="wordmark">
          <span className="mark" aria-hidden="true">
            W
          </span>
          Wonder
        </Link>
        <nav className="site-nav" aria-label="Primary">
          <a className="navlink" href="/#how">
            How it works
          </a>
          <a className="navlink" href="/#example">
            Example
          </a>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="navlink" type="button">
                Sign in
              </button>
            </SignInButton>
            <a className="btn btn-sm" href="/#start">
              Try it
            </a>
          </Show>
          <Show when="signed-in">
            <Link className="navlink" href="/home">
              Home
            </Link>
            <UserButton />
          </Show>
        </nav>
      </div>
    </header>
  )
}
