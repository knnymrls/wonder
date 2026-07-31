import { LiquidGlassFilter } from '@/components/liquid-glass-filter'
import { LandingNav } from '@/components/landing-nav'
import { LandingHero } from '@/components/landing-hero'
import { LandingHowItWorks } from '@/components/landing-how-it-works'
import { LandingTaste } from '@/components/landing-taste'
import { LandingCta } from '@/components/landing-cta'
import { LandingFooter } from '@/components/landing-footer'

export default function LandingPage() {
  return (
    <div className="relative flex min-h-screen w-full flex-col items-center gap-24 bg-cream sm:gap-32 md:gap-[148px]">
      <LiquidGlassFilter />
      <LandingNav />
      <LandingHero />
      <LandingHowItWorks />
      <LandingTaste />
      <LandingCta />
      <LandingFooter />
    </div>
  )
}
