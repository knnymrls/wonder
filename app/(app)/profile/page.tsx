'use client'

import { useSyncExternalStore, type ReactNode } from 'react'
import { SignOutButton, useClerk, useUser } from '@clerk/nextjs'
import { useMutation, useQuery } from 'convex/react'
import { api } from '@/convex/_generated/api'
import type { CuriosityMode, DepthPreference } from '@/features/profile/types'
import { Toggle } from '@/components/controls'
import { EditableChips } from '@/components/editable-chips'
import { BillingSection } from '@/components/billing-section'
import { PushToggle } from '@/components/push-toggle'
import { DeleteAccount } from '@/components/delete-account'

const DEPTH: [DepthPreference, string][] = [
  ['light', 'Light'],
  ['balanced', 'Balanced'],
  ['deep', 'Deep'],
]
const CURIOSITY: [CuriosityMode, string][] = [
  ['comfort_zone', 'Comfort zone'],
  ['adjacent', 'Adjacent'],
  ['wild', 'Wild'],
]

/** Borderless white card on the cream canvas — separation by fill, not outline. */
function Card({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-3xl bg-white p-5">
      {children}
    </section>
  )
}

function CardLabel({ children }: { children: ReactNode }) {
  return (
    <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-ink/40">
      {children}
    </p>
  )
}

/** A delivery setting row: label + detail on the left, a Toggle on the right. */
function ToggleRow({
  title,
  detail,
  defaultOn,
  onChange,
}: {
  title: string
  detail: string
  defaultOn: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <div className="row">
      <div className="row-main">
        <p className="body" style={{ margin: 0, fontWeight: 550 }}>
          {title}
        </p>
        <p className="meta">{detail}</p>
      </div>
      <Toggle defaultOn={defaultOn} onChange={onChange} />
    </div>
  )
}

export default function ProfilePage() {
  const profile = useQuery(api.profiles.get)
  // SMS is dormant until Twilio is provisioned — hide the toggle until it can
  // actually deliver, so we never show a control that silently no-ops (mirrors
  // how PushToggle gates on the VAPID key).
  const channels = useQuery(api.profiles.channels)
  // Phone lives in Clerk (verified there, then synced to Convex by StoreUser) so
  // SMS only ever texts a real, opted-in number. `openUserProfile` is Clerk's
  // add/verify/remove flow — phone is never required, only added if they want SMS.
  const { user } = useUser()
  const { openUserProfile } = useClerk()
  const phone = user?.primaryPhoneNumber?.phoneNumber
  // Show the detected zone so the delivery time is unambiguous. Client-only via
  // useSyncExternalStore: the server snapshot is '' (it doesn't know the browser
  // zone), so there's no hydration mismatch. Matches the zone StoreUser persists
  // for the delivery cron.
  const timezone = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => '',
  )
  // Optimistic so edits reflect instantly — and so a second rapid edit reads the
  // already-updated profile instead of a stale one (no lost removals).
  const update = useMutation(api.profiles.update).withOptimisticUpdate(
    (store, args) => {
      const current = store.getQuery(api.profiles.get, {})
      if (current) store.setQuery(api.profiles.get, {}, { ...current, ...args })
    },
  )

  return (
    <div className="flex-1 bg-cream">
      <div className="mx-auto flex w-full max-w-[684px] flex-col gap-5 px-6 pb-28 pt-8">
        <header className="flex flex-col gap-1.5">
          <h1 className="text-[28px] font-semibold tracking-[-0.02em] text-plum sm:text-[32px]">
            Profile
          </h1>
          <p className="text-sm text-ink/55">Teach Wonder what your brain likes.</p>
        </header>

        {profile === undefined ? (
          <p className="text-sm text-ink/50">Loading…</p>
        ) : profile === null ? (
          <p className="text-sm text-ink/50">No preferences yet.</p>
        ) : (
          <>
            <Card>
              <EditableChips
                label="Interests"
                topics={profile.interests}
                placeholder="e.g. ancient history…"
                onChange={(next) => update({ interests: next })}
              />
              <EditableChips
                label="Topics to avoid"
                topics={profile.avoidTopics}
                placeholder="e.g. sports…"
                onChange={(next) => update({ avoidTopics: next })}
              />
            </Card>

            <Card>
              <div className="flex flex-col gap-3">
                <CardLabel>Depth</CardLabel>
                <div className="chip-row">
                  {DEPTH.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="topic-chip"
                      data-selected={profile.depthPreference === value ? 'true' : undefined}
                      aria-pressed={profile.depthPreference === value}
                      onClick={() => update({ depthPreference: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-col gap-3">
                <CardLabel>Curiosity mode</CardLabel>
                <div className="chip-row">
                  {CURIOSITY.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="topic-chip"
                      data-selected={profile.curiosityMode === value ? 'true' : undefined}
                      aria-pressed={profile.curiosityMode === value}
                      onClick={() => update({ curiosityMode: value })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className="text-[13px] text-ink/55">
                  How far Wonder wanders from what you already know.
                </p>
              </div>
            </Card>

            <Card>
              <CardLabel>Delivery</CardLabel>
              <div>
                <ToggleRow
                  title="Email"
                  detail="Your article each morning"
                  defaultOn={profile.emailEnabled}
                  onChange={(on) => update({ emailEnabled: on })}
                />
                {channels?.sms ? (
                  <>
                    <ToggleRow
                      title="SMS"
                      detail={phone ? 'A teaser link, texted each day' : 'A texted teaser link — needs a phone number'}
                      defaultOn={profile.smsEnabled}
                      onChange={(on) => update({ smsEnabled: on })}
                    />
                    {profile.smsEnabled ? (
                      <div className="row">
                        <div className="row-main">
                          <p className="body" style={{ margin: 0, fontWeight: 550 }}>
                            Phone number
                          </p>
                          {/* data-ph-mask: keep the phone number out of session replays. */}
                          <p className="meta" data-ph-mask>
                            {phone ?? 'No phone number added yet'}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openUserProfile()}
                        >
                          {phone ? 'Manage' : 'Add'}
                        </button>
                      </div>
                    ) : null}
                  </>
                ) : null}
                <PushToggle defaultOn={!!profile.pushEnabled} />
                <div className="row">
                  <div className="row-main">
                    <p className="body" style={{ margin: 0, fontWeight: 550 }}>
                      Delivery time
                    </p>
                    <p className="meta">
                      When your article arrives{timezone ? ` · ${timezone}` : ', local time'}
                    </p>
                  </div>
                  <input
                    type="time"
                    className="time-input"
                    defaultValue={profile.deliveryTime}
                    aria-label="Delivery time"
                    onChange={(e) => {
                      if (e.target.value) update({ deliveryTime: e.target.value })
                    }}
                  />
                </div>
              </div>
            </Card>
          </>
        )}

        <BillingSection />

        <Card>
          <CardLabel>Account</CardLabel>
          <SignOutButton redirectUrl="/">
            <button
              type="button"
              className="w-full text-left text-[15px] font-medium text-ink/70 transition-colors hover:text-ink"
            >
              Sign out
            </button>
          </SignOutButton>
          <DeleteAccount />
        </Card>
      </div>
    </div>
  )
}
