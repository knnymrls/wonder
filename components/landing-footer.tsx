import Link from 'next/link'
import {
  WonderMark,
  IconInstagram,
  IconTiktok,
} from '@/components/landing-icons'

export function LandingFooter() {
  return (
    // text-white on the <footer> (not the anchors) so the legacy `a { color:
    // inherit }` reset can't override it — anchors inherit white from here.
    <footer className="bg-footer flex w-full flex-col items-center overflow-hidden px-6 pb-6 pt-28 text-white md:pt-[144px]">
      <div className="flex w-full max-w-[684px] flex-col items-center justify-between gap-6 sm:flex-row">
        <div className="flex flex-col items-center gap-4 sm:flex-row sm:gap-9">
          <Link href="/" className="flex items-center gap-2">
            <WonderMark className="h-6 w-[31px]" aria-hidden={true} />
            <span className="text-2xl font-semibold tracking-[-1.2px]">
              Wonder
            </span>
          </Link>
          <nav
            aria-label="Legal"
            className="flex items-center gap-6 text-sm font-medium"
          >
            <Link href="/privacy" className="lp-footer-link">
              Privacy
            </Link>
            <Link href="/terms" className="lp-footer-link">
              Terms
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-4">
          <a
            href="https://instagram.com"
            aria-label="Wonder on Instagram"
            target="_blank"
            rel="noreferrer"
            className="lp-footer-link"
          >
            <IconInstagram className="size-6" aria-hidden={true} />
          </a>
          <a
            href="https://tiktok.com"
            aria-label="Wonder on TikTok"
            target="_blank"
            rel="noreferrer"
            className="lp-footer-link"
          >
            <IconTiktok className="size-6" aria-hidden={true} />
          </a>
        </div>
      </div>
    </footer>
  )
}
