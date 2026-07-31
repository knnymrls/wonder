import { AuthFlow } from '../../_auth/auth-flow'
import { SsoCallback } from '../../_auth/sso-callback'

// Mirror of /sign-up: the catch-all also catches `/sign-in/sso-callback`.
export default async function SignInPage({
  params,
}: {
  params: Promise<{ 'sign-in'?: string[] }>
}) {
  const { 'sign-in': segments } = await params
  if (segments?.[0] === 'sso-callback') return <SsoCallback />
  return <AuthFlow intent="sign-in" />
}
