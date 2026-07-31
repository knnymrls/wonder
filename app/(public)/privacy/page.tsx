import type { Metadata } from 'next'
import Link from 'next/link'
import { LegalPage } from '@/components/legal-page'

export const metadata: Metadata = {
  title: 'Privacy Policy · Wonder',
  description: 'How Wonder collects, uses, and protects your information.',
}

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="July 30, 2026">
      <p>
        This Privacy Policy explains how Wonder (“Wonder,” “we,” “us”), a personalized
        learning service operated by independent developers (the “Service”), collects,
        uses, and protects your information. By using the Service, you agree to this
        policy.
      </p>

      <h2>1. Information we collect</h2>
      <ul>
        <li>
          <strong>Account information:</strong> your email address (and, if you sign in
          that way, basic profile details from your sign-in provider), managed through our
          authentication provider. If you enable SMS delivery, the phone number you add.
        </li>
        <li>
          <strong>Learning preferences:</strong> the interests, topics, and settings you
          provide so we can personalize your articles, plus your time zone so we can
          schedule delivery.
        </li>
        <li>
          <strong>Usage &amp; analytics:</strong> how you interact with the Service (pages
          viewed, articles read, features used), collected via analytics tooling. This
          includes session recordings — playback of on-screen interactions, with text
          inputs masked — used to understand and improve the experience.
        </li>
        <li>
          <strong>Payment information:</strong> processed by our payment provider, Stripe.
          We do not store your full card number.
        </li>
        <li>
          <strong>Content:</strong> the articles generated for your account and your
          feedback on them.
        </li>
      </ul>

      <h2>2. How we use your information</h2>
      <ul>
        <li>to generate and personalize your daily articles;</li>
        <li>to deliver the Service, including email delivery if you enable it;</li>
        <li>to process subscriptions and payments;</li>
        <li>to operate, secure, analyze, and improve the Service;</li>
        <li>to communicate with you about your account and the Service.</li>
      </ul>

      <h2>3. Service providers</h2>
      <p>
        We share information with trusted providers who process it on our behalf, only as
        needed to operate the Service:
      </p>
      <ul>
        <li><strong>Clerk</strong> — authentication and account management;</li>
        <li><strong>Convex</strong> — application database and backend;</li>
        <li><strong>OpenAI</strong> — AI generation of article content;</li>
        <li><strong>Stripe</strong> — payment processing;</li>
        <li><strong>Resend</strong> — email delivery;</li>
        <li><strong>Twilio</strong> — SMS delivery, if you enable it;</li>
        <li>
          <strong>Web push services</strong> — your browser or device’s push service
          (e.g. Apple, Google, Mozilla), if you enable push notifications;
        </li>
        <li><strong>PostHog</strong> — product analytics and session recordings.</li>
      </ul>
      <p>
        These providers are bound by their own terms and privacy commitments. We do not
        sell your personal information.
      </p>

      <h2>4. Email, SMS &amp; push communications</h2>
      <p>
        If you enable email delivery, we send your daily article and occasional reminders
        (for example, before your free trial ends). You can turn email off anytime in your
        profile, and every email includes an unsubscribe option. We also send essential
        transactional messages related to your account and billing.
      </p>
      <p>
        If you opt in to SMS, we text you a short teaser linking to each day’s article.
        Message and data rates may apply; reply STOP to any message to opt out, or turn
        SMS off in your profile. If you opt in to push notifications, we send a daily alert
        through your browser or device’s push service; you can turn push off in your
        profile or your device settings.
      </p>

      <h2>5. Data retention</h2>
      <p>
        We retain your information while your account is active and as needed to provide
        the Service. You can delete your account and associated data anytime from your
        profile, which also cancels any active subscription; you may also request deletion
        by contacting us.
      </p>

      <h2>6. Your rights</h2>
      <p>
        Depending on where you live, you may have the right to access, correct, export, or
        delete your personal information. To exercise these rights, email us at{' '}
        <a href="mailto:wkoverfield@gmail.com">wkoverfield@gmail.com</a>.
      </p>

      <h2>7. Cookies &amp; tracking</h2>
      <p>
        We use cookies and similar technologies to keep you signed in and to understand how
        the Service is used. You can control cookies through your browser settings, though
        some features may not work without them.
      </p>
      <p>
        Before you create an account, we store a randomly generated identifier in your
        browser so we can offer a sample article, prevent abuse, and link that preview to
        your account if you sign up. The prompt and interests you enter for a preview are
        stored with this identifier. You can clear it anytime by clearing your browser
        storage.
      </p>

      <h2>8. Children</h2>
      <p>
        The Service is not directed to children under 13, and we do not knowingly collect
        personal information from them. If you believe a child has provided us information,
        contact us and we will delete it.
      </p>

      <h2>9. Security</h2>
      <p>
        We use reasonable technical and organizational measures to protect your
        information. No method of transmission or storage is completely secure, so we
        cannot guarantee absolute security.
      </p>

      <h2>10. Changes to this policy</h2>
      <p>
        We may update this policy from time to time. Material changes will be reflected by
        updating the “Last updated” date above.
      </p>

      <h2>11. Contact</h2>
      <p>
        Questions about your privacy? Email us at{' '}
        <a href="mailto:wkoverfield@gmail.com">wkoverfield@gmail.com</a>. See also our{' '}
        <Link href="/terms">Terms of Service</Link>.
      </p>
    </LegalPage>
  )
}
