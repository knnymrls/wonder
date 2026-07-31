import { AuthFlow } from '../../_auth/auth-flow'
import { SsoCallback } from '../../_auth/sso-callback'

// The optional catch-all also matches `/sign-up/sso-callback` (where Google OAuth
// lands), so branch on the segment rather than giving the callback its own route.
export default async function SignUpPage({
  params,
}: {
  params: Promise<{ 'sign-up'?: string[] }>
}) {
  const { 'sign-up': segments } = await params
  if (segments?.[0] === 'sso-callback') return <SsoCallback />
  return <AuthFlow intent="sign-up" />
}
