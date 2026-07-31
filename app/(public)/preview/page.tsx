import Link from 'next/link'
import { GenerationFlow } from '@/components/generation-flow'

export default async function PreviewGenerationPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; demo?: string }>
}) {
  const { q, demo } = await searchParams
  const prompt = q?.trim()

  if (!prompt) {
    return (
      <div
        className="reading stack"
        style={{ gap: 16, minHeight: '60vh', justifyContent: 'center' }}
      >
        <p className="lead">Tell us what you’re curious about first.</p>
        <Link className="btn" href="/#start" style={{ width: 'fit-content' }}>
          ‹ Back to start
        </Link>
      </div>
    )
  }

  return <GenerationFlow prompt={prompt} demo={demo === '1'} />

}
