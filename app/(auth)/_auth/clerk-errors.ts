// Clerk's Future API returns `{ error }` objects (and the few we throw are these
// same shapes). Both carry a stable `code` and a user-facing `longMessage`.

type ClerkErrorLike = { code?: string; message?: string; longMessage?: string } | null | undefined

/** The stable machine code on a Clerk error, if any (e.g. `form_identifier_exists`). */
export function codeOf(err: unknown): string | undefined {
  return (err as ClerkErrorLike)?.code
}

/** A user-facing message: Clerk's longMessage/message, else the fallback. */
export function friendlyMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.',
): string {
  const e = err as ClerkErrorLike
  return e?.longMessage || e?.message || fallback
}
