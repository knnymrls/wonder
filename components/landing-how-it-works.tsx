import { IconWonder, IconPerson, IconClock } from '@/components/landing-icons'

const steps = [
  { Icon: IconWonder, label: 'Wonder about anything' },
  { Icon: IconPerson, label: 'It learns what fascinates you' },
  { Icon: IconClock, label: 'Learn something new every day' },
]

export function LandingHowItWorks() {
  return (
    <section className="flex w-full flex-col items-center gap-9 px-6">
      <h2 className="text-[28px] font-medium text-black sm:text-[32px]">
        How it works
      </h2>
      <div className="grid w-full max-w-[684px] grid-cols-1 gap-x-12 gap-y-10 sm:grid-cols-3">
        {steps.map(({ Icon, label }) => (
          <div
            key={label}
            className="flex flex-col items-center gap-6 py-5 text-center"
          >
            <Icon className="size-20" aria-hidden={true} />
            <p className="max-w-[12rem] text-xl font-medium text-ink/80">
              {label}
            </p>
          </div>
        ))}
      </div>
    </section>
  )
}
