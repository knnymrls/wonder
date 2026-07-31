export const FOCUS_PROMPT_EVENT = 'wonder:focus-prompt'

/**
 * Summon the landing hero search box. CTAs ("Sign up", "Try Wonder for free")
 * call this instead of navigating away — the LandingPrompt component listens
 * for the event and owns the actual smooth-scroll, focus, and ring pulse.
 */
export function focusHeroPrompt() {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(FOCUS_PROMPT_EVENT))
}
