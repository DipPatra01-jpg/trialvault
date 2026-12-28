'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Bell,
  BellRing,
  Plus,
  Trash2,
  Edit3,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  RefreshCw,
  X,
  Sparkles,
  ShieldAlert,
  Check,
  Wallet,
} from 'lucide-react';

type Category = 'ai_dev' | 'streaming' | 'shopping' | 'apps';
type BillingCycle = 'monthly' | 'yearly' | 'weekly';
type TrialStatus = 'active' | 'cancelled';

interface Reminder {
  id?: string;
  days_before: number;
  status?: string;
  scheduled_for?: string;
}

interface Trial {
  id: string;
  title: string;
  category: Category;
  amount: number;
  billing_cycle: BillingCycle;
  start_date: string;
  expiry_date: string;
  expiry_time?: string | null;
  payment_method?: string | null;
  cancel_instructions?: string | null;
  status: TrialStatus;
  source?: string | null;
  reminders?: Reminder[];
}

interface FormState {
  title: string;
  category: Category;
  amount: string;
  billing_cycle: BillingCycle;
  start_date: string;
  expiry_date: string;
  expiry_time: string;
  payment_method: string;
  cancel_instructions: string;
}

const CATEGORY_LABELS: Record<Category, string> = {
  ai_dev: 'AI & Dev Tools',
  streaming: 'Streaming',
  shopping: 'Shopping',
  apps: 'Apps & Utility',
};

const CATEGORY_COLORS: Record<Category, string> = {
  ai_dev: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  streaming: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  shopping: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  apps: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

const CYCLE_SHORT: Record<BillingCycle, string> = {
  monthly: '/mo',
  yearly: '/yr',
  weekly: '/wk',
};

const EMPTY_FORM: FormState = {
  title: '',
  category: 'apps',
  amount: '',
  billing_cycle: 'monthly',
  start_date: '',
  expiry_date: '',
  expiry_time: '23:59',
  payment_method: '',
  cancel_instructions: '',
};

function getExpiryTimestamp(trial: Trial): number {
  const timePart = (trial.expiry_time || '23:59').slice(0, 5);
  const parsed = new Date(`${trial.expiry_date}T${timePart}:00`);
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
}

function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}

function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '—';
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDisplayTime(timeStr?: string | null): string {
  if (!timeStr) return '11:59 PM';
  const [hStr, mStr] = timeStr.slice(0, 5).split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${suffix}`;
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Expired';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
}

function formatAgo(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  if (totalSec < 60) return `${totalSec}s ago`;
  const mins = Math.floor(totalSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function downloadICS(trial: Trial) {
  const timePart = (trial.expiry_time || '23:59').slice(0, 5);
  const start = new Date(`${trial.expiry_date}T${timePart}:00`);
  if (Number.isNaN(start.getTime())) return;
  const alertStart = new Date(start.getTime() - 15 * 60 * 1000);

  const pad = (n: number) => String(n).padStart(2, '0');
  const toICS = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
      d.getUTCHours()
    )}${pad(d.getUTCMinutes())}00Z`;

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TrialVault//Trial Alert//EN',
    'BEGIN:VEVENT',
    `UID:${trial.id}@trialvault`,
    `DTSTAMP:${toICS(new Date())}`,
    `DTSTART:${toICS(alertStart)}`,
    `DTEND:${toICS(start)}`,
    `SUMMARY:Cancel ${trial.title} before ${formatINR(trial.amount)} charge`,
    `DESCRIPTION:${(trial.cancel_instructions || 'Cancel before auto-renewal.').replace(/\n/g, '\\n')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${trial.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-trial.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function TrialVaultPage() {
  const [trials, setTrials] = useState<Trial[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [filter, setFilter] = useState<'all' | 'active' | 'debited' | 'cancelled'>('all');

  // Notifications
  const [notifPermission, setNotifPermission] = useState<string>('default');
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const notifiedRef = useRef<Set<string>>(new Set());

  // Popups & Modals
  const [dismissedWarnIds, setDismissedWarnIds] = useState<Set<string>>(new Set());
  const [dismissedDebitIds, setDismissedDebitIds] = useState<Set<string>>(new Set());
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTrial, setEditingTrial] = useState<Trial | null>(null);
  const [selectedTrial, setSelectedTrial] = useState<Trial | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Extract Form
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [rawEmail, setRawEmail] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fetchTrials = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true);
    try {
      const res = await fetch('/api/trials', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load trials');
      const data = await res.json();
      const list: Trial[] = Array.isArray(data) ? data : data.trials ?? [];
      setTrials(list);
      setSelectedTrial((prev) =>
        prev ? list.find((t) => t.id === prev.id) ?? null : null
      );
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  // Init clock + service worker + notification permission
  useEffect(() => {
    queueMicrotask(() => {
      setNowMs(Date.now());
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotifPermission(Notification.permission);
      }
    });

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {});
    }

    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Initial fetch + 30s auto-refresh
  useEffect(() => {
    queueMicrotask(() => {
      void fetchTrials(false);
    });
    const poll = setInterval(() => {
      void fetchTrials(true);
    }, 30000);
    return () => clearInterval(poll);
  }, [fetchTrials]);

  const sendOSNotification = useCallback(
    async (title: string, body: string, tag: string) => {
      if (typeof window === 'undefined' || !('Notification' in window)) return;
      if (Notification.permission !== 'granted') return;

      const options: NotificationOptions = {
        body,
        tag,
        requireInteraction: true,
        icon: '/favicon.ico',
      };

      try {
        const reg =
          swRegRef.current ||
          ('serviceWorker' in navigator
            ? await navigator.serviceWorker.ready
            : null);
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, options);
        } else {
          new Notification(title, options);
        }
      } catch {
        try {
          new Notification(title, options);
        } catch {}
      }
    },
    []
  );

  // Trigger OS notifications for <= 2 min warning AND auto-debited (<= 0)
  useEffect(() => {
    if (nowMs === 0 || notifPermission !== 'granted') return;

    for (const trial of trials) {
      if (trial.status !== 'active') continue;
      const expiryMs = getExpiryTimestamp(trial);
      if (!expiryMs) continue;
      const msLeft = expiryMs - nowMs;

      if (msLeft > 0 && msLeft <= 2 * 60 * 1000) {
        const key = `${trial.id}:warn2m`;
        if (!notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          void sendOSNotification(
            `⚠️ ${trial.title} ends in < 2 min!`,
            `Cancel now or ${formatINR(trial.amount)} will be debited from ${
              trial.payment_method || 'your account'
            }.`,
            key
          );
        }
      } else if (msLeft <= 0) {
        const key = `${trial.id}:debited`;
        if (!notifiedRef.current.has(key)) {
          notifiedRef.current.add(key);
          void sendOSNotification(
            `💸 ${formatINR(trial.amount)} Debited — ${trial.title}`,
            `Not cancelled in time. ${formatINR(trial.amount)} has been debited from ${
              trial.payment_method || 'your account'
            }.`,
            key
          );
        }
      }
    }
  }, [nowMs, trials, notifPermission, sendOSNotification]);

  const handleEnableAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('Your browser does not support notifications.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      await sendOSNotification(
        'TrialVault Alerts Enabled',
        'You will get alerts 2 minutes before expiry and immediately if a trial gets debited.',
        'trialvault-test'
      );
    }
  };

  const handleExtract = async () => {
    if (!rawEmail.trim()) return;
    setExtracting(true);
    setErrorMsg('');
    try {
      const res = await fetch('/api/trials/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: rawEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Extraction failed');
      const extracted = data.data ?? data;
      setForm({
        title: extracted.title || '',
        category: extracted.category || 'apps',
        amount: extracted.amount != null ? String(extracted.amount) : '',
        billing_cycle: extracted.billing_cycle || 'monthly',
        start_date: extracted.start_date || '',
        expiry_date: extracted.expiry_date || '',
        expiry_time: extracted.expiry_time || '23:59',
        payment_method: extracted.payment_method || '',
        cancel_instructions: extracted.cancel_instructions || '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Extraction failed');
    } finally {
      setExtracting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.expiry_date || !form.amount) {
      setErrorMsg('Title, amount, and expiry date are required.');
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      const payload = {
        title: form.title.trim(),
        category: form.category,
        amount: Number(form.amount),
        billing_cycle: form.billing_cycle,
        start_date: form.start_date || form.expiry_date,
        expiry_date: form.expiry_date,
        expiry_time: form.expiry_time || '23:59',
        payment_method: form.payment_method.trim() || null,
        cancel_instructions: form.cancel_instructions.trim() || null,
      };

      const url = editingTrial ? `/api/trials/${editingTrial.id}` : '/api/trials';
      const method = editingTrial ? 'PATCH' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Failed to save trial');
      }

      setShowAddModal(false);
      setEditingTrial(null);
      setForm(EMPTY_FORM);
      setRawEmail('');
      await fetchTrials(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save trial');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (trial: Trial, nextStatus: TrialStatus) => {
    try {
      const res = await fetch(`/api/trials/${trial.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) throw new Error('Failed to update status');
      await fetchTrials(true);
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/trials/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Delete failed');
      setConfirmDeleteId(null);
      if (selectedTrial?.id === id) setSelectedTrial(null);
      await fetchTrials(true);
    } catch (err) {
      console.error(err);
    }
  };

  const openEdit = (trial: Trial) => {
    setEditingTrial(trial);
    setForm({
      title: trial.title,
      category: trial.category,
      amount: String(trial.amount),
      billing_cycle: trial.billing_cycle,
      start_date: trial.start_date,
      expiry_date: trial.expiry_date,
      expiry_time: (trial.expiry_time || '23:59').slice(0, 5),
      payment_method: trial.payment_method || '',
      cancel_instructions: trial.cancel_instructions || '',
    });
    setRawEmail('');
    setErrorMsg('');
    setShowAddModal(true);
  };

  // Derived states
  const activeTrials = trials.filter((t) => t.status === 'active');
  const debitedTrials =
    nowMs > 0
      ? activeTrials.filter((t) => getExpiryTimestamp(t) - nowMs <= 0)
      : [];
  const upcomingActiveTrials =
    nowMs > 0
      ? activeTrials.filter((t) => getExpiryTimestamp(t) - nowMs > 0)
      : activeTrials;
  const cancelledTrials = trials.filter((t) => t.status === 'cancelled');

  const totalAtRisk = upcomingActiveTrials.reduce((sum, t) => sum + Number(t.amount || 0), 0);
  const totalDebited = debitedTrials.reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const urgentWarningPopup =
    nowMs > 0
      ? activeTrials.find((t) => {
          const left = getExpiryTimestamp(t) - nowMs;
          return left > 0 && left <= 2 * 60 * 1000 && !dismissedWarnIds.has(t.id);
        }) ?? null
      : null;

  const debitedPopup =
    nowMs > 0
      ? debitedTrials.find((t) => !dismissedDebitIds.has(t.id)) ?? null
      : null;

  const duplicateWarning =
    !editingTrial &&
    form.title.trim().length > 1 &&
    trials.some((t) => t.title.toLowerCase() === form.title.trim().toLowerCase());

  const filteredTrials = trials
    .filter((t) => {
      if (filter === 'cancelled') return t.status === 'cancelled';
      if (filter === 'debited') {
        return t.status === 'active' && nowMs > 0 && getExpiryTimestamp(t) - nowMs <= 0;
      }
      if (filter === 'active') {
        return t.status === 'active' && (nowMs === 0 || getExpiryTimestamp(t) - nowMs > 0);
      }
      return true;
    })
    .sort((a, b) => getExpiryTimestamp(a) - getExpiryTimestamp(b));

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">TrialVault</h1>
              <p className="text-xs text-zinc-400">Free trial & auto-renewal tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void fetchTrials(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              title="Refresh trials"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Sync
            </button>

            <button
              onClick={handleEnableAlerts}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                notifPermission === 'granted'
                  ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border border-amber-500/40 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              {notifPermission === 'granted' ? (
                <>
                  <BellRing className="h-3.5 w-3.5" />
                  Alerts On
                </>
              ) : (
                <>
                  <Bell className="h-3.5 w-3.5" />
                  Enable Alerts
                </>
              )}
            </button>

            <button
              onClick={() => {
                setEditingTrial(null);
                setForm(EMPTY_FORM);
                setRawEmail('');
                setErrorMsg('');
                setShowAddModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Trial
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {/* Debited Warning Banner */}
        {debitedTrials.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-red-500/50 bg-red-950/50 p-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-400">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold text-red-200">
                  {formatINR(totalDebited)} debited from your account ({debitedTrials.length}{' '}
                  {debitedTrials.length === 1 ? 'trial' : 'trials'} not cancelled on time)
                </p>
                <p className="text-xs text-red-300/80">
                  {debitedTrials
                    .map(
                      (t) =>
                        `${t.title} (${formatINR(t.amount)} via ${
                          t.payment_method || 'saved account'
                        })`
                    )
                    .join(' • ')}
                </p>
              </div>
            </div>
            <button
              onClick={() => setFilter('debited')}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
            >
              View Debited
            </button>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
            <p className="text-xs text-zinc-400">Active Trials</p>
            <p className="mt-1 text-2xl font-bold">{upcomingActiveTrials.length}</p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
            <p className="text-xs text-zinc-400">At Risk</p>
            <p className="mt-1 text-2xl font-bold text-amber-300">{formatINR(totalAtRisk)}</p>
          </div>
          <div className="rounded-2xl border border-red-900/60 bg-red-950/25 p-4">
            <p className="text-xs text-red-300/80">Debited (Missed)</p>
            <p className="mt-1 text-2xl font-bold text-red-400">{formatINR(totalDebited)}</p>
          </div>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4">
            <p className="text-xs text-zinc-400">Cancelled & Safe</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">{cancelledTrials.length}</p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'all', label: `All (${trials.length})` },
              { key: 'active', label: `Active (${upcomingActiveTrials.length})` },
              { key: 'debited', label: `Debited (${debitedTrials.length})` },
              { key: 'cancelled', label: `Cancelled (${cancelledTrials.length})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              onClick={() => setFilter(tab.key)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                filter === tab.key
                  ? tab.key === 'debited'
                    ? 'bg-red-600 text-white'
                    : 'bg-indigo-600 text-white'
                  : 'border border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Trial Grid */}
        {loading ? (
          <div className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-12 text-center text-sm text-zinc-400">
            Loading your trials…
          </div>
        ) : filteredTrials.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 p-12 text-center">
            <p className="text-sm font-medium text-zinc-300">No trials in this view</p>
            <p className="mt-1 text-xs text-zinc-500">
              Add a trial manually or wait for Gmail Auto-Sync.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTrials.map((trial) => {
              const expiryMs = getExpiryTimestamp(trial);
              const msLeft = nowMs > 0 ? expiryMs - nowMs : 1;
              const isDebited = trial.status === 'active' && nowMs > 0 && msLeft <= 0;
              const isUrgent =
                trial.status === 'active' && nowMs > 0 && msLeft > 0 && msLeft <= 2 * 60 * 1000;
              const isCancelled = trial.status === 'cancelled';

              return (
                <div
                  key={trial.id}
                  onClick={() => setSelectedTrial(trial)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isDebited
                      ? 'border-red-500/60 bg-red-950/30 hover:border-red-400'
                      : isUrgent
                      ? 'animate-pulse border-amber-400/80 bg-amber-950/30'
                      : isCancelled
                      ? 'border-zinc-800/70 bg-zinc-900/40 opacity-75'
                      : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        CATEGORY_COLORS[trial.category] || CATEGORY_COLORS.apps
                      }`}
                    >
                      {CATEGORY_LABELS[trial.category] || 'Apps'}
                    </span>

                    {isDebited ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
                        <Wallet className="h-3 w-3" />
                        AUTO-DEBITED
                      </span>
                    ) : isCancelled ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Cancelled
                      </span>
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isUrgent
                            ? 'bg-amber-500 text-zinc-950'
                            : 'bg-zinc-800 text-zinc-200'
                        }`}
                      >
                        <Clock className="h-3 w-3" />
                        {nowMs > 0 ? formatCountdown(msLeft) : '—'}
                      </span>
                    )}
                  </div>

                  <div className="mt-3">
                    <h3 className="text-base font-bold text-zinc-100">{trial.title}</h3>
                    <p className="mt-0.5 text-lg font-extrabold text-white">
                      {formatINR(trial.amount)}
                      <span className="ml-0.5 text-xs font-medium text-zinc-400">
                        {CYCLE_SHORT[trial.billing_cycle] || '/mo'}
                      </span>
                    </p>
                  </div>

                  {isDebited ? (
                    <div className="mt-3 rounded-xl border border-red-500/40 bg-red-950/60 p-2.5 text-xs text-red-200">
                      <p className="font-semibold">
                        {formatINR(trial.amount)} debited from{' '}
                        {trial.payment_method || 'your account'}
                      </p>
                      <p className="mt-0.5 text-red-300/80">
                        Missed deadline {formatAgo(Math.abs(msLeft))} (
                        {formatDisplayDate(trial.expiry_date)} at{' '}
                        {formatDisplayTime(trial.expiry_time)})
                      </p>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-1 text-xs text-zinc-400">
                      <p>
                        Auto-charge:{' '}
                        <span className="text-zinc-200">
                          {formatDisplayDate(trial.expiry_date)} at{' '}
                          {formatDisplayTime(trial.expiry_time)}
                        </span>
                      </p>
                      {trial.payment_method && (
                        <p className="flex items-center gap-1.5">
                          <CreditCard className="h-3.5 w-3.5 text-zinc-500" />
                          <span className="truncate">{trial.payment_method}</span>
                        </p>
                      )}
                    </div>
                  )}

                  <div
                    className="mt-4 flex items-center gap-2 border-t border-zinc-800/80 pt-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {!isCancelled ? (
                      <button
                        onClick={() => void handleToggleStatus(trial, 'cancelled')}
                        className="flex-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        {isDebited ? 'Mark Refunded / Cancelled' : 'Mark Cancelled'}
                      </button>
                    ) : (
                      <button
                        onClick={() => void handleToggleStatus(trial, 'active')}
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
                      >
                        Restore Active
                      </button>
                    )}

                    <button
                      onClick={() => openEdit(trial)}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-700"
                      title="Edit trial"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>

                    <button
                      onClick={() => downloadICS(trial)}
                      className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-700"
                      title="Download calendar reminder"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                    </button>

                    {confirmDeleteId === trial.id ? (
                      <button
                        onClick={() => void handleDelete(trial.id)}
                        className="rounded-lg bg-red-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-red-500"
                      >
                        Confirm
                      </button>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(trial.id)}
                        className="rounded-lg border border-zinc-700 bg-zinc-800 p-1.5 text-red-400 hover:bg-red-950/60"
                        title="Delete trial"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Money Debited Popup (takes priority over 2-min warning) */}
      {debitedPopup && (
        <div className="fixed bottom-5 right-5 z-50 w-[calc(100%-2.5rem)] max-w-sm rounded-2xl border-2 border-red-500 bg-zinc-950 p-4 shadow-2xl shadow-red-950/80">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-red-400">
              <Wallet className="h-5 w-5" />
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Money Debited!
              </span>
            </div>
            <button
              onClick={() =>
                setDismissedDebitIds((prev) => new Set(prev).add(debitedPopup.id))
              }
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm text-zinc-200">
            <span className="font-bold text-red-300">{formatINR(debitedPopup.amount)}</span> has
            been debited from{' '}
            <span className="font-semibold text-white">
              {debitedPopup.payment_method || 'your account'}
            </span>{' '}
            because <span className="font-semibold text-white">{debitedPopup.title}</span> was not
            cancelled before {formatDisplayTime(debitedPopup.expiry_time)}.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => void handleToggleStatus(debitedPopup, 'cancelled')}
              className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Mark Cancelled / Refunded
            </button>
            <button
              onClick={() => {
                setSelectedTrial(debitedPopup);
                setDismissedDebitIds((prev) => new Set(prev).add(debitedPopup.id));
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              Details
            </button>
          </div>
        </div>
      )}

      {/* <= 2 Min Urgent Warning Popup */}
      {!debitedPopup && urgentWarningPopup && (
        <div className="fixed bottom-5 right-5 z-50 w-[calc(100%-2.5rem)] max-w-sm animate-bounce rounded-2xl border-2 border-amber-400 bg-zinc-950 p-4 shadow-2xl shadow-amber-950/70">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-400">
              <AlertTriangle className="h-5 w-5" />
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Cancel Now!
              </span>
            </div>
            <button
              onClick={() =>
                setDismissedWarnIds((prev) => new Set(prev).add(urgentWarningPopup.id))
              }
              className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm text-zinc-200">
            <span className="font-bold text-white">{urgentWarningPopup.title}</span> expires in{' '}
            <span className="font-bold text-amber-300">
              {formatCountdown(getExpiryTimestamp(urgentWarningPopup) - nowMs)}
            </span>
            . Cancel now or{' '}
            <span className="font-bold text-red-300">
              {formatINR(urgentWarningPopup.amount)}
            </span>{' '}
            will be debited from {urgentWarningPopup.payment_method || 'your account'}.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={() => void handleToggleStatus(urgentWarningPopup, 'cancelled')}
              className="flex-1 rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              I Cancelled It
            </button>
            <button
              onClick={() => setSelectedTrial(urgentWarningPopup)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
            >
              How to Cancel
            </button>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selectedTrial && (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
          onClick={() => setSelectedTrial(null)}
        >
          <div
            className="h-full w-full max-w-md overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    CATEGORY_COLORS[selectedTrial.category] || CATEGORY_COLORS.apps
                  }`}
                >
                  {CATEGORY_LABELS[selectedTrial.category] || 'Apps'}
                </span>
                <h2 className="mt-2 text-xl font-bold">{selectedTrial.title}</h2>
                <p className="text-lg font-extrabold text-indigo-300">
                  {formatINR(selectedTrial.amount)}
                  <span className="text-xs font-normal text-zinc-400">
                    {CYCLE_SHORT[selectedTrial.billing_cycle] || '/mo'}
                  </span>
                </p>
              </div>
              <button
                onClick={() => setSelectedTrial(null)}
                className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedTrial.status === 'active' &&
              nowMs > 0 &&
              getExpiryTimestamp(selectedTrial) - nowMs <= 0 && (
                <div className="rounded-xl border border-red-500/60 bg-red-950/50 p-4 text-sm text-red-200">
                  <p className="flex items-center gap-2 font-bold text-red-300">
                    <Wallet className="h-4 w-4" />
                    Money Debited from Account
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">
                    {formatINR(selectedTrial.amount)} has been debited from{' '}
                    <strong>{selectedTrial.payment_method || 'your saved account'}</strong> because
                    this trial was not cancelled before{' '}
                    {formatDisplayDate(selectedTrial.expiry_date)} at{' '}
                    {formatDisplayTime(selectedTrial.expiry_time)}.
                  </p>
                </div>
              )}

            <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 text-xs">
              <div>
                <p className="text-zinc-500">Started</p>
                <p className="mt-0.5 font-semibold text-zinc-200">
                  {formatDisplayDate(selectedTrial.start_date)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Auto-Charge Date</p>
                <p className="mt-0.5 font-semibold text-zinc-200">
                  {formatDisplayDate(selectedTrial.expiry_date)} at{' '}
                  {formatDisplayTime(selectedTrial.expiry_time)}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Payment Method</p>
                <p className="mt-0.5 font-semibold text-zinc-200">
                  {selectedTrial.payment_method || '—'}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Source</p>
                <p className="mt-0.5 font-semibold text-zinc-200">
                  {selectedTrial.source || 'Manual'}
                </p>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                How to Cancel
              </h3>
              <p className="mt-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 p-3.5 text-sm leading-relaxed text-zinc-200">
                {selectedTrial.cancel_instructions ||
                  'No cancellation instructions saved yet.'}
              </p>
            </div>

            {selectedTrial.reminders && selectedTrial.reminders.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
                  Scheduled Pre-Charge Alerts
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedTrial.reminders.map((r, i) => (
                    <div
                      key={r.id || i}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-900/50 px-3 py-2 text-xs"
                    >
                      <span>{r.days_before}d before expiry</span>
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300">
                        {r.status || 'pending'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => openEdit(selectedTrial)}
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-800 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-700"
              >
                Edit Details
              </button>
              <button
                onClick={() => downloadICS(selectedTrial)}
                className="flex-1 rounded-lg bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Add to Calendar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          onClick={() => setShowAddModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-zinc-950 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {editingTrial ? 'Edit Trial' : 'Add Trial'}
              </h2>
              <button
                onClick={() => setShowAddModal(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingTrial && (
              <div className="space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5">
                <label className="text-xs font-semibold text-indigo-300">
                  Paste trial email to auto-fill with AI
                </label>
                <textarea
                  rows={3}
                  value={rawEmail}
                  onChange={(e) => setRawEmail(e.target.value)}
                  placeholder="Paste confirmation email text here..."
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-2.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleExtract()}
                  disabled={extracting || !rawEmail.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {extracting ? 'Extracting…' : 'Extract Details'}
                </button>
              </div>
            )}

            {duplicateWarning && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                A trial named <strong>{form.title}</strong> already exists.
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {errorMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-xs">
              <div>
                <label className="mb-1 block text-zinc-400">Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-zinc-400">Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as Category })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"
                  >
                    <option value="ai_dev">AI & Dev Tools</option>
                    <option value="streaming">Streaming</option>
                    <option value="shopping">Shopping</option>
                    <option value="apps">Apps & Utility</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">Amount (₹) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">Cycle</label>
                  <select
                    value={form.billing_cycle}
                    onChange={(e) =>
                      setForm({ ...form, billing_cycle: e.target.value as BillingCycle })
                    }
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-zinc-400">Start Date</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">End Date *</label>
                  <input
                    required
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-zinc-400">End Time</label>
                  <input
                    type="time"
                    value={form.expiry_time}
                    onChange={(e) => setForm({ ...form, expiry_time: e.target.value })}
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-2 text-zinc-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-zinc-400">Payment Method</label>
                <input
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  placeholder="e.g., HDFC Visa ••4219 or UPI Autopay"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-zinc-400">How to Cancel</label>
                <textarea
                  rows={2}
                  value={form.cancel_instructions}
                  onChange={(e) =>
                    setForm({ ...form, cancel_instructions: e.target.value })
                  }
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-zinc-700 px-4 py-2 font-semibold text-zinc-300 hover:bg-zinc-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  {saving ? 'Saving…' : editingTrial ? 'Save Changes' : 'Add Trial'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
