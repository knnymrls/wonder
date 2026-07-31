const cards = [
  {
    img: '/landing/chills.jpg',
    title: 'Why music gives you chills',
    body: "That shiver down your spine is literally dopamine — your brain's reward system firing at a moment of musical surprise it didn't see coming.",
  },
  {
    img: '/landing/pyramids.jpg',
    title: 'How old the pyramids really are',
    body: 'Old enough to break your brain: Cleopatra lived closer in time to the first Moon landing than to the building of the Great Pyramid.',
  },
  {
    img: '/landing/venus.jpg',
    title: 'Why a day on Venus is so strange',
    body: 'Venus spins so slowly that a single day there — one full rotation — takes 243 Earth days. But it circles the Sun in just 225.',
  },
  {
    img: '/landing/onions.jpg',
    title: 'Why onions make you cry',
    body: 'Cutting an onion ruptures its cells, releasing sulfur compounds that drift up and react with your tears into a tiny cloud of acid.',
  },
]

export function LandingTaste() {
  return (
    <section className="flex w-full flex-col items-center gap-9 px-6">
      <h2 className="text-center text-[28px] font-medium text-black sm:text-[32px]">
        A taste of what you can wonder about
      </h2>
      <div className="grid w-full max-w-[684px] grid-cols-1 gap-4 sm:grid-cols-2">
        {cards.map((card) => (
          <article
            key={card.title}
            className="flex flex-col gap-3 rounded-3xl border border-card-line/50 bg-white p-5"
          >
            <div className="aspect-[1344/768] w-full overflow-hidden rounded-[20px] bg-fill">
              <img
                src={card.img}
                alt=""
                width={760}
                height={434}
                loading="lazy"
                className="size-full object-cover"
              />
            </div>
            <div className="flex w-full flex-col gap-2">
              <h3 className="text-lg font-medium text-ink">{card.title}</h3>
              <p className="line-clamp-2 text-base text-ink/80">{card.body}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
