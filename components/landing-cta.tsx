'use client'

import { WonderCloud } from '@/components/landing-icons'
import { focusHeroPrompt } from '@/lib/focus-prompt'

export function LandingCta() {
  return (
    <section className="w-full px-6">
      <div className="bg-cta relative mx-auto flex w-full max-w-[684px] flex-col items-center gap-9 overflow-hidden rounded-[36px] px-6 pb-[84px] pt-12 text-center sm:px-12">
        <WonderCloud
          aria-hidden={true}
          className="pointer-events-none absolute left-1/2 top-[54%] w-[92%] -translate-x-1/2 text-coral"
        />
        <div className="relative flex max-w-[373px] flex-col items-center gap-2">
          <h2 className="text-balance text-[28px] font-medium leading-tight text-white sm:text-[32px]">
            Never run out of things to wonder about.
          </h2>
          <p className="text-balance text-base text-white/80">
            Unlimited wonders, a new one every day, made just for you.
          </p>
        </div>
        <div className="relative flex w-full max-w-[316px] flex-col items-center gap-2">
          <a
            href="#start"
            onClick={(event) => {
              event.preventDefault()
              focusHeroPrompt()
            }}
            className="lp-cta flex h-11 items-center justify-center rounded-full bg-white/80 px-4 text-base font-medium transition duration-200 hover:scale-[1.03] hover:bg-white active:scale-[0.97]"
          >
            Try Wonder for free
          </a>
          <p className="text-sm text-white/80">
            Then $4.99/month. Cancel anytime.
          </p>
        </div>
      </div>
    </section>
  )
}
