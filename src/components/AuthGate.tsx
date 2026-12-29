'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ShieldAlert,
  LogOut,
  Eye,
  EyeOff,
  Sparkles,
  BellRing,
  Lock,
} from 'lucide-react';
import { createSupabaseBrowser } from '@/lib/supabase-browser';

export function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [supabase] = useState(() => createSupabaseBrowser());
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setUserEmail(data.user?.email ?? null);
      setChecking(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserEmail(session?.user?.email ?? null);
      setChecking(false);
    });

    return () => listener.subscription.unsubscribe();
  }, [supabase]);

  // Allow public pages (like /privacy) without forcing login
  if (pathname === '/privacy') {
    return <>{children}</>;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');

    try {
      if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) throw err;
        if (!data.session) {
          setMessage('Account created! Check your email to confirm, then log in.');
        }
      } else {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) throw err;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  if (checking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 text-sm text-zinc-400">
        Loading TrialVault…
      </div>
    );
  }

  if (!userEmail) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-950 px-4 py-12 text-zinc-100">
        <div className="mx-auto grid w-full max-w-4xl items-center gap-10 md:grid-cols-2">
          {/* Left: Public Landing Hero */}
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <ShieldAlert className="h-3.5 w-3.5" />
              Stop surprise auto-renewals
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
              Never pay for a forgotten free trial again.
            </h1>

            <p className="text-sm leading-relaxed text-zinc-400">
              TrialVault extracts renewal dates, amounts, and cancellation steps from trial
              emails and PDF invoices — then tracks live countdowns and alerts you before money
              leaves your account.
            </p>

            <div className="space-y-3 text-sm text-zinc-300">
              <div className="flex items-start gap-2.5">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-indigo-400" />
                <span>Paste any email or invoice PDF to auto-fill details in seconds.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Live countdowns, urgent popups, OS alerts, and `.ics` calendar export.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>100% private per-user vault protected by Row Level Security.</span>
              </div>
            </div>

            <p className="text-xs text-zinc-500">
              By creating an account, you agree to our{' '}
              <Link href="/privacy" className="text-indigo-400 underline hover:text-indigo-300">
                Privacy Policy
              </Link>
              .
            </p>
          </div>

          {/* Right: Sign Up / Sign In Card */}
          <div className="w-full space-y-5 rounded-2xl border border-zinc-800 bg-zinc-900/80 p-6 shadow-xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/20 text-indigo-400">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold">TrialVault</h2>
                <p className="text-xs text-zinc-400">
                  {mode === 'login'
                    ? 'Sign in to your private vault'
                    : 'Create your free account'}
                </p>
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {error}
              </div>
            )}
            {message && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                {message}
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-sm">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-400">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 pr-10 text-zinc-100 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute inset-y-0 right-0 flex items-center px-3 text-zinc-400 hover:text-zinc-200"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {busy ? 'Please wait…' : mode === 'login' ? 'Sign In' : 'Create Free Account'}
              </button>
            </form>

            <button
              type="button"
              onClick={() => {
                setMode(mode === 'login' ? 'signup' : 'login');
                setError('');
                setMessage('');
              }}
              className="w-full text-center text-xs text-zinc-400 hover:text-zinc-200"
            >
              {mode === 'login'
                ? "Don't have an account? Sign up"
                : 'Already have an account? Sign in'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b border-zinc-800/70 bg-zinc-950 px-4 py-1.5 text-[11px] text-zinc-400">
        <Link href="/privacy" className="hover:text-zinc-200">
          Privacy
        </Link>
        <div className="flex items-center gap-3">
          <span>Signed in as {userEmail}</span>
          <button
            onClick={() => void supabase.auth.signOut()}
            className="inline-flex items-center gap-1 rounded-md border border-zinc-700 px-2 py-0.5 text-zinc-300 hover:bg-zinc-800"
          >
            <LogOut className="h-3 w-3" />
            Sign out
          </button>
        </div>
      </div>
      {children}
    </div>
  );
}
