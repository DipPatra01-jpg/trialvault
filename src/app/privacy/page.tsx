import Link from 'next/link';
import { ShieldAlert, ArrowLeft } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-zinc-950 px-4 py-12 text-zinc-100">
      <div className="mx-auto max-w-2xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-400 hover:text-indigo-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to TrialVault
        </Link>

        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/20 text-indigo-400">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
            <p className="text-xs text-zinc-400">Last updated: 29 December 2026</p>
          </div>
        </div>

        <div className="space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 text-sm leading-relaxed text-zinc-300">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">1. What We Store</h2>
            <p>
              TrialVault stores your account email address and the subscription records you save
              (service name, category, amount, billing cycle, renewal date/time, payment method
              label, and cancellation instructions).
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">2. How Email & PDF Extraction Works</h2>
            <p>
              When you paste a trial email or upload an invoice PDF/image, its contents are sent
              to the Google Gemini API solely to extract structured renewal details. TrialVault
              does <strong>not</strong> store raw full emails or PDF files after extraction, and
              does not sell your data or share it with advertisers.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">3. Data Isolation & Security</h2>
            <p>
              Every trial and reminder is protected by Supabase Authentication and Postgres Row
              Level Security (RLS). Passwords are one-way hashed by Supabase and are never visible
              to TrialVault administrators. Other users cannot access your records.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">4. Notifications & Local Settings</h2>
            <p>
              Notification preferences, theme selection, and dismissed popup state are stored
              locally in your browser (<code>localStorage</code>). Browser alerts require your
              explicit permission and can be turned off at any time in the app header or Settings.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-base font-semibold text-white">5. Deleting Your Data</h2>
            <p>
              You can delete any individual trial at any time inside the dashboard. To request
              full account deletion, contact the site owner via the email listed in the app.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
