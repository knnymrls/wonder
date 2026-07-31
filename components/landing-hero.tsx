import { LandingHeadline } from '@/components/landing-headline'
import { LandingPrompt } from '@/components/landing-prompt'

export function LandingHero() {
  return (
    <section className="bg-hero relative flex w-full flex-col items-center overflow-hidden px-6 pb-24 pt-28 sm:pt-36 md:pb-[204px] md:pt-[204px]">
      {/* Marks where the nav flips from white to primary black on scroll. */}
      <div
        id="lp-nav-sentinel"
        aria-hidden="true"
        className="pointer-events-none absolute left-0 top-[68%] h-px w-px"
      />
      <div className="flex w-full max-w-[684px] flex-col items-center gap-9">
        <div className="flex w-full flex-col items-center gap-2 text-center">
          <LandingHeadline />
          <p className="max-w-[34rem] text-lg text-plum/80">
            Tell us what you&rsquo;re curious about. Wonder writes
            <br className="hidden sm:inline" /> you a short lesson you actually
            want to finish.
          </p>
        </div>
        <LandingPrompt />
      </div>
    </section>
  )
}
