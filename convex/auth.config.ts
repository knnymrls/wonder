// `process` isn't typed in Convex's config typecheck context; declare it locally.
declare const process: { env: { CLERK_JWT_ISSUER_DOMAIN?: string } }

// Same value as the Clerk Frontend API URL. Set on the deployment with
// `npx convex env set CLERK_JWT_ISSUER_DOMAIN <url>`. Fail the deploy loudly if
// missing, rather than silently rejecting every JWT at runtime.
const domain = process.env.CLERK_JWT_ISSUER_DOMAIN
if (!domain) {
  throw new Error(
    'CLERK_JWT_ISSUER_DOMAIN is not set on this Convex deployment. ' +
      'Run: npx convex env set CLERK_JWT_ISSUER_DOMAIN <Clerk Frontend API URL>',
  )
}

export default {
  providers: [{ domain, applicationID: 'convex' }],
}
