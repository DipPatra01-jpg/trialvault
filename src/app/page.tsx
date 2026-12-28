'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  CalendarPlus,
  ChevronRight,
  Clock,
  Cpu,
  CreditCard,
  Inbox,
  Mail,
  Pencil,
  PlayCircle,
  Plus,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TimerReset,
  UploadCloud,
  X,
} from 'lucide-react';

type Reminder = {
  id: string;
  days_before: number;
  remind_on: string;
  status: string;
};

type Trial = {
  id: string;
  title: string;
  category: 'ai_dev' | 'streaming' | 'shopping' | 'apps';
  amount: number;
  billing_cycle: 'monthly' | 'yearly' | 'weekly';
  payment_method: string;
  start_date: string;
  expiry_date: string;
  expiry_time?: string;
  source: string;
  cancel_notes: string;
  status: 'active' | 'cancelled';
  reminders?: Reminder[];
};

const TODAY = () => new Date().toISOString().slice(0, 10);

function getExpiryMs(trial: Trial): number {
  const time =
    trial.expiry_time && /^\d{2}:\d{2}$/.test(trial.expiry_time)
      ? trial.expiry_time
      : '23:59';
  return new Date(`${trial.expiry_date}T${time}:00`).getTime();
}

function formatCountdown(msLeft: number): string {
  if (msLeft <= 0) return 'Time up';
  const totalSec = Math.floor(msLeft / 1000);
  const days = Math.floor(totalSec / 86400);
  const hrs = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  if (days >= 1) return `${days}d ${hrs}h ${mins}m left`;
  if (hrs >= 1) return `${hrs}h ${mins}m ${String(secs).padStart(2, '0')}s left`;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')} left`;
}

function formatINR(num: number) {
  return `₹${Number(num || 0).toLocaleString('en-IN')}`;
}

function formatDate(dateStr: string, timeStr?: string) {
  if (!dateStr) return '-';
  const base = new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  return timeStr && timeStr !== '23:59' ? `${base}, ${timeStr}` : base;
}

function cycleSuffix(cycle: string) {
  if (cycle === 'yearly') return '/yr';
  if (cycle === 'weekly') return '/wk';
  return '/mo';
}

function categoryMeta(cat: string) {
  if (cat === 'streaming') return { label: 'Streaming', Icon: PlayCircle, cls: 'bg-purple-50 text-purple-600' };
  if (cat === 'shopping') return { label: 'Shopping', Icon: ShoppingBag, cls: 'bg-amber-50 text-amber-600' };
  if (cat === 'apps') return { label: 'Apps & Fitness', Icon: Smartphone, cls: 'bg-emerald-50 text-emerald-600' };
  return { label: 'AI & Dev Tools', Icon: Cpu, cls: 'bg-blue-50 text-blue-600' };
}

function downloadCalendarAlert(trial: Trial) {
  const dateCompact = trial.expiry_date.replace(/-/g, '');
  const desc = [
    `Cancel ${trial.title} before auto-debit of ₹${trial.amount}/${trial.billing_cycle}.`,
    trial.payment_method ? `Payment: ${trial.payment_method}` : '',
    trial.cancel_notes ? `How to cancel: ${trial.cancel_notes}` : '',
  ]
    .filter(Boolean)
    .join('\\n');

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//TrialVault//Free Trial Reminder//EN',
    'BEGIN:VEVENT',
    `UID:${trial.id}@trialvault.app`,
    `DTSTART;VALUE=DATE:${dateCompact}`,
    `SUMMARY:Cancel ${trial.title} Trial (₹${trial.amount})`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:-P1D',
    'ACTION:DISPLAY',
    `DESCRIPTION:${trial.title} auto-charges ₹${trial.amount} tomorrow!`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${trial.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-reminder.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function TrialVaultPage() {
  const [trials, setTrials] = useState<Trial[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [selected, setSelected] = useState<Trial | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [editing, setEditing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [notifPerm, setNotifPerm] = useState<'default' | 'granted' | 'denied' | 'unsupported'>('default');
  const notifiedRef = useRef<Set<string>>(new Set());

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<'email' | 'upload'>('email');
  const [emailText, setEmailText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add form state
  const [form, setForm] = useState({
    title: '',
    category: 'ai_dev' as Trial['category'],
    amount: '',
    billing_cycle: 'monthly' as Trial['billing_cycle'],
    payment_method: '',
    start_date: '',
    expiry_date: '',
    expiry_time: '23:59',
    cancel_notes: '',
    source: 'Forwarded Email',
  });

  // Edit form state
  const [editForm, setEditForm] = useState({
    title: '',
    category: 'ai_dev' as Trial['category'],
    amount: '',
    billing_cycle: 'monthly' as Trial['billing_cycle'],
    payment_method: '',
    expiry_date: '',
    expiry_time: '23:59',
    cancel_notes: '',
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  }

  async function fetchTrials() {
    try {
      const res = await fetch('/api/trials');
      const json = await res.json();
      if (res.ok && Array.isArray(json.data)) {
        setTrials(json.data);
        setSelected((prev) =>
          prev ? json.data.find((t: Trial) => t.id === prev.id) || null : null
        );
      }
    } catch {
      showToast('Failed to load trials from Supabase.');
    } finally {
      setLoading(false);
    }
  }

  // Initial load + 1s live countdown ticker + 30s auto-sync + Service Worker registration
  useEffect(() => {
    let active = true;

    const tick = setInterval(() => {
      if (active) setNowMs(Date.now());
    }, 1000);

    async function load() {
      try {
        const res = await fetch('/api/trials');
        const json = await res.json();
        if (active && res.ok && Array.isArray(json.data)) {
          setTrials(json.data);
          setSelected((prev) =>
            prev ? json.data.find((t: Trial) => t.id === prev.id) || null : null
          );
        }
      } catch {
        if (active) showToast('Failed to load trials from Supabase.');
      } finally {
        if (active) setLoading(false);
      }
    }

    queueMicrotask(() => {
      if (!active) return;
      setNowMs(Date.now());
      if (typeof window !== 'undefined' && 'Notification' in window) {
        setNotifPerm(Notification.permission);
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker.register('/sw.js').catch(() => {});
        }
      } else {
        setNotifPerm('unsupported');
      }
    });

    load();
    const poll = setInterval(load, 30_000);

    return () => {
      active = false;
      clearInterval(tick);
      clearInterval(poll);
    };
  }, []);

  // Eye-catching in-app popup when ANY active trial has <= 2 minutes left
  const urgentTrial = useMemo(() => {
    if (!nowMs) return null;
    return (
      trials.find((t) => {
        if (t.status !== 'active' || dismissedIds.includes(t.id)) return false;
        const left = getExpiryMs(t) - nowMs;
        return left > 0 && left <= 120_000;
      }) || null
    );
  }, [trials, nowMs, dismissedIds]);

  // OS-level notification banner that appears OVER other apps (Windows, Mac, Android, iOS Home Screen)
  useEffect(() => {
    if (!urgentTrial || notifPerm !== 'granted') return;
    if (notifiedRef.current.has(urgentTrial.id)) return;
    notifiedRef.current.add(urgentTrial.id);

    const title = `⏰ ${urgentTrial.title} charges ${formatINR(urgentTrial.amount)} soon!`;
    const body =
      urgentTrial.cancel_notes ||
      `Cancel before auto-debit via ${urgentTrial.payment_method || 'Card / UPI'}.`;

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/globe.svg',
            requireInteraction: true,
            tag: urgentTrial.id,
          })
        )
        .catch(() => new Notification(title, { body, requireInteraction: true }));
    } else {
      new Notification(title, { body, requireInteraction: true });
    }
  }, [urgentTrial, notifPerm]);

  async function enableNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Notifications are not supported in this browser.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      showToast('Alerts enabled! You will be notified over other apps.');
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.ready : null;
      if (reg) {
        reg.showNotification('TrialVault Alerts Active', {
          body: 'You will get a popup here whenever a trial is 2 minutes from charging.',
          icon: '/globe.svg',
        });
      } else {
        new Notification('TrialVault Alerts Active', {
          body: 'You will get a popup here whenever a trial is 2 minutes from charging.',
        });
      }
    } else {
      showToast('Permission blocked. Allow notifications in browser site settings.');
    }
  }

  const kpis = useMemo(() => {
    const active = trials.filter((t) => t.status === 'active');
    const cancelled = trials.filter((t) => t.status === 'cancelled');
    const chargingSoon = nowMs
      ? active.filter((t) => {
          const left = getExpiryMs(t) - nowMs;
          return left >= 0 && left <= 7 * 86400 * 1000;
        }).length
      : 0;
    const atRisk = active.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const saved = cancelled.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    return { activeCount: active.length, chargingSoon, atRisk, saved };
  }, [trials, nowMs]);

  const categoryCounts = useMemo(() => {
    const pool = trials.filter((t) => statusFilter === 'all' || t.status === statusFilter);
    return {
      all: pool.length,
      ai_dev: pool.filter((t) => t.category === 'ai_dev').length,
      streaming: pool.filter((t) => t.category === 'streaming').length,
      shopping: pool.filter((t) => t.category === 'shopping').length,
      apps: pool.filter((t) => t.category === 'apps').length,
    };
  }, [trials, statusFilter]);

  const isDuplicateTitle = useMemo(() => {
    const clean = form.title.trim().toLowerCase();
    if (!clean) return false;
    return trials.some((t) => t.status === 'active' && t.title.trim().toLowerCase() === clean);
  }, [form.title, trials]);

  const filteredTrials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trials.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (category !== 'all' && t.category !== category) return false;
      if (
        q &&
        !(
          t.title.toLowerCase().includes(q) ||
          (t.payment_method || '').toLowerCase().includes(q) ||
          (t.cancel_notes || '').toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [trials, search, category, statusFilter]);

  function openAddModal() {
    const now = TODAY();
    setForm({
      title: '',
      category: 'ai_dev',
      amount: '',
      billing_cycle: 'monthly',
      payment_method: '',
      start_date: now,
      expiry_date: now,
      expiry_time: '23:59',
      cancel_notes: '',
      source: 'Forwarded Email',
    });
    setEmailText('');
    setFile(null);
    setMode('email');
    setModalOpen(true);
  }

  function openDrawer(trial: Trial) {
    setSelected(trial);
    setConfirmDelete(false);
    setEditing(false);
    setEditForm({
      title: trial.title,
      category: trial.category,
      amount: String(trial.amount),
      billing_cycle: trial.billing_cycle,
      payment_method: trial.payment_method || '',
      expiry_date: trial.expiry_date,
      expiry_time: trial.expiry_time || '23:59',
      cancel_notes: trial.cancel_notes || '',
    });
  }

  async function handleExtract() {
    setExtracting(true);
    try {
      let res: Response;
      if (mode === 'upload' && file) {
        const fd = new FormData();
        fd.append('file', file);
        res = await fetch('/api/trials/extract', { method: 'POST', body: fd });
      } else {
        if (!emailText.trim()) {
          showToast('Paste a trial email first.');
          setExtracting(false);
          return;
        }
        res = await fetch('/api/trials/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: emailText }),
        });
      }

      const json = await res.json();
      if (!res.ok || !json.data) {
        showToast(json.error || 'Extraction failed. Check your Gemini key.');
        return;
      }

      const d = json.data;
      const now = TODAY();
      setForm({
        title: d.title || '',
        category: d.category || 'ai_dev',
        amount: String(d.amount ?? ''),
        billing_cycle: d.billing_cycle || 'monthly',
        payment_method: d.payment_method || '',
        start_date: d.start_date || now,
        expiry_date: d.expiry_date || now,
        expiry_time: d.expiry_time || '23:59',
        cancel_notes: d.cancel_notes || '',
        source: mode === 'upload' ? 'Uploaded Screenshot' : 'Forwarded Email',
      });
      showToast(`Detected "${categoryMeta(d.category).label}" — review & save!`);
    } catch {
      showToast('Network error during extraction.');
    } finally {
      setExtracting(false);
    }
  }

  async function handleSaveTrial(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/trials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          amount: Number(form.amount || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast(json.error || 'Failed to save trial.');
        return;
      }
      setModalOpen(false);
      await fetchTrials();
      showToast(`Saved "${form.title}" with live countdown!`);
    } catch {
      showToast('Network error while saving.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/trials/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          amount: Number(editForm.amount || 0),
        }),
      });
      if (!res.ok) {
        showToast('Failed to update trial.');
        return;
      }
      setEditing(false);
      await fetchTrials();
      showToast('Trial updated!');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStatus(trial: Trial) {
    const nextStatus = trial.status === 'active' ? 'cancelled' : 'active';
    const res = await fetch(`/api/trials/${trial.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      await fetchTrials();
      showToast(
        nextStatus === 'cancelled'
          ? `Marked cancelled — saved ${formatINR(trial.amount)}!`
          : 'Reopened trial tracking.'
      );
    }
  }

  async function handleDelete(trial: Trial) {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    const res = await fetch(`/api/trials/${trial.id}`, { method: 'DELETE' });
    if (res.ok) {
      setSelected(null);
      setConfirmDelete(false);
      await fetchTrials();
      showToast('Trial deleted.');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <TimerReset className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-semibold leading-tight truncate">TrialVault</h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">Free Trial &amp; Auto-Renewal Tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                onClick={enableNotifications}
                title="Enable OS notifications"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs sm:text-sm font-medium transition"
              >
                <BellRing className="w-4 h-4 text-blue-600" />
                <span className="hidden sm:inline">Enable Alerts</span>
              </button>
            )}
            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white text-sm font-medium shadow-sm transition shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Trial</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">
        {/* KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Charging Soon (≤ 7d)</p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-bold">{kpis.chargingSoon}</p>
              <p className="mt-1 text-xs text-amber-600 font-medium">Cancel before auto-debit</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Active Free Trials</p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-bold">{kpis.activeCount}</p>
              <p className="mt-1 text-xs text-emerald-600 font-medium">Saved {formatINR(kpis.saved)} by cancelling</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">At-Risk Auto-Charges</p>
              <p className="mt-1.5 text-2xl sm:text-3xl font-bold">{formatINR(kpis.atRisk)}</p>
              <p className="mt-1 text-xs text-rose-600 font-medium">If left uncancelled</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="bg-white rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by app, plan, card/UPI..."
                className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sm bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-700"
            >
              <option value="active">Active Trials</option>
              <option value="all">All Trials</option>
              <option value="cancelled">Cancelled / Saved</option>
            </select>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {[
              { id: 'all', label: `All (${categoryCounts.all})` },
              { id: 'ai_dev', label: `AI & Dev (${categoryCounts.ai_dev})` },
              { id: 'streaming', label: `Streaming (${categoryCounts.streaming})` },
              { id: 'shopping', label: `Shopping (${categoryCounts.shopping})` },
              { id: 'apps', label: `Apps & Fitness (${categoryCounts.apps})` },
            ].map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 transition ${
                  category === c.id
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </section>

        {/* List */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-700">Upcoming Auto-Charge Deadlines</h2>
            <span className="text-xs text-slate-500">{filteredTrials.length} shown</span>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Loading your trials from Supabase...
            </div>
          ) : filteredTrials.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
              <Inbox className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">No matching trials found</p>
              <p className="text-xs text-slate-500 mt-1">Clear filters or click &ldquo;Add Trial&rdquo; to track a new one.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTrials.map((trial) => {
                const meta = categoryMeta(trial.category);
                const Icon = meta.Icon;
                const msLeft = nowMs ? getExpiryMs(trial) - nowMs : 0;
                const isCritical = trial.status === 'active' && msLeft > 0 && msLeft <= 120_000;
                const badgeText =
                  trial.status === 'cancelled'
                    ? 'Cancelled (Saved)'
                    : !nowMs
                    ? 'Calculating...'
                    : formatCountdown(msLeft);

                const badgeCls =
                  trial.status === 'cancelled'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : msLeft <= 0
                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                    : isCritical
                    ? 'bg-rose-600 text-white border-rose-600 animate-pulse shadow-sm'
                    : msLeft <= 3 * 86400 * 1000
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : msLeft <= 7 * 86400 * 1000
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200';

                return (
                  <button
                    key={trial.id}
                    onClick={() => openDrawer(trial)}
                    className={`w-full text-left rounded-2xl border p-3.5 sm:p-4 shadow-sm transition flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 ${
                      isCritical
                        ? 'border-rose-400 bg-rose-50/70 hover:bg-rose-50'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl ${meta.cls} flex items-center justify-center shrink-0`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{trial.title}</p>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {formatINR(trial.amount)}
                          {cycleSuffix(trial.billing_cycle)} • {trial.payment_method || 'Card / UPI'} • {meta.label}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pl-13 sm:pl-0">
                      <span className="text-xs text-slate-400">Ends {formatDate(trial.expiry_date, trial.expiry_time)}</span>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-mono font-semibold border ${badgeCls}`}>{badgeText}</span>
                      <ChevronRight className="w-4 h-4 text-slate-400 hidden sm:block" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* EYE-CATCHING <= 2 MINUTE URGENT POPUP */}
      {urgentTrial && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-rose-950/70 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl bg-gradient-to-br from-rose-600 via-red-600 to-amber-500 p-[3px] shadow-2xl animate-pulse">
            <div className="rounded-[21px] bg-white p-6 text-center space-y-4">
              <div className="w-16 h-16 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
                <BellRing className="w-8 h-8 animate-bounce" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-rose-600">
                  Final Countdown Alert
                </p>
                <h2 className="mt-1 text-xl font-extrabold text-slate-900">
                  {urgentTrial.title}
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Auto-debits <span className="font-bold text-slate-900">{formatINR(urgentTrial.amount)}</span> via{' '}
                  {urgentTrial.payment_method || 'Card / UPI'} in:
                </p>
              </div>

              <div className="py-3 px-4 rounded-2xl bg-rose-50 border border-rose-200 font-mono text-4xl font-black text-rose-600 tracking-wider">
                {formatCountdown(getExpiryMs(urgentTrial) - nowMs)}
              </div>

              {urgentTrial.cancel_notes && (
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                  {urgentTrial.cancel_notes}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  onClick={() => handleToggleStatus(urgentTrial)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm"
                >
                  Mark Cancelled (Save {formatINR(urgentTrial.amount)})
                </button>
                <button
                  onClick={() => setDismissedIds((prev) => [...prev, urgentTrial.id])}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-medium"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Trial Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Add &amp; Extract Free Trial</h3>
                <p className="text-xs text-slate-500">Live countdown + smart web category lookup</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  onClick={() => setMode('email')}
                  className={`py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 ${
                    mode === 'email' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" /> Paste Email
                </button>
                <button
                  onClick={() => setMode('upload')}
                  className={`py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 ${
                    mode === 'upload' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" /> Upload Screenshot
                </button>
              </div>

              {mode === 'email' ? (
                <textarea
                  rows={4}
                  value={emailText}
                  onChange={(e) => setEmailText(e.target.value)}
                  placeholder="Paste your 'Welcome to your free trial' email here..."
                  className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-blue-400">
                  <UploadCloud className="w-6 h-6 text-blue-500 mb-1.5" />
                  <span className="text-xs font-medium text-slate-700 text-center">
                    {file ? file.name : 'Choose a screenshot (JPG/PNG) or PDF'}
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
              )}

              <button
                onClick={handleExtract}
                disabled={extracting}
                className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                {extracting ? 'Extracting with Gemini...' : 'Extract Trial Details with AI'}
              </button>

              {isDuplicateTitle && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>An active trial with this name already exists.</span>
                </div>
              )}

              <form onSubmit={handleSaveTrial} className="space-y-3 pt-2 border-t border-slate-200">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Name *</label>
                    <input
                      required
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                    <select
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value as Trial['category'] })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="ai_dev">AI &amp; Dev Tools</option>
                      <option value="streaming">Streaming</option>
                      <option value="shopping">Shopping</option>
                      <option value="apps">Apps &amp; Fitness</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={form.amount}
                      onChange={(e) => setForm({ ...form, amount: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Cycle</label>
                    <select
                      value={form.billing_cycle}
                      onChange={(e) => setForm({ ...form, billing_cycle: e.target.value as Trial['billing_cycle'] })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="monthly">Monthly</option>
                      <option value="yearly">Yearly</option>
                      <option value="weekly">Weekly</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Payment</label>
                    <input
                      value={form.payment_method}
                      onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                      placeholder="UPI / Card"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Start Date *</label>
                    <input
                      type="date"
                      required
                      value={form.start_date}
                      onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">End Date *</label>
                    <input
                      type="date"
                      required
                      value={form.expiry_date}
                      onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-medium text-slate-700 mb-1">End Time</label>
                    <input
                      type="time"
                      value={form.expiry_time}
                      onChange={(e) => setForm({ ...form, expiry_time: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">How to Cancel</label>
                  <input
                    value={form.cancel_notes}
                    onChange={(e) => setForm({ ...form, cancel_notes: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100">
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium">
                    {saving ? 'Saving...' : 'Save Trial'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex justify-end"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <aside className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-blue-600 uppercase">{categoryMeta(selected.category).label}</p>
                <h3 className="text-base font-semibold truncate">{selected.title}</h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => setEditing(!editing)}
                  title="Edit trial"
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  <Pencil className="w-4 h-4" />
                </button>
                <button onClick={() => setSelected(null)} className="p-2 rounded-lg text-slate-400 hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5">
              {editing ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Service Name</label>
                    <input
                      required
                      value={editForm.title}
                      onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                      <select
                        value={editForm.category}
                        onChange={(e) => setEditForm({ ...editForm, category: e.target.value as Trial['category'] })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="ai_dev">AI &amp; Dev Tools</option>
                        <option value="streaming">Streaming</option>
                        <option value="shopping">Shopping</option>
                        <option value="apps">Apps &amp; Fitness</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹)</label>
                      <input
                        type="number"
                        min="0"
                        required
                        value={editForm.amount}
                        onChange={(e) => setEditForm({ ...editForm, amount: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Auto-Charge Date</label>
                      <input
                        type="date"
                        required
                        value={editForm.expiry_date}
                        onChange={(e) => setEditForm({ ...editForm, expiry_date: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Time</label>
                      <input
                        type="time"
                        value={editForm.expiry_time}
                        onChange={(e) => setEditForm({ ...editForm, expiry_time: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Payment Method</label>
                    <input
                      value={editForm.payment_method}
                      onChange={(e) => setEditForm({ ...editForm, payment_method: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">How to Cancel</label>
                    <input
                      value={editForm.cancel_notes}
                      onChange={(e) => setEditForm({ ...editForm, cancel_notes: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div className="flex gap-2 pt-2">
                    <button type="button" onClick={() => setEditing(false)} className="flex-1 py-2 rounded-xl border border-slate-200 text-xs font-medium">
                      Cancel
                    </button>
                    <button type="submit" disabled={saving} className="flex-1 py-2 rounded-xl bg-blue-600 text-white text-xs font-medium">
                      {saving ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-2xl font-bold">
                      {formatINR(selected.amount)}
                      <span className="text-xs font-medium text-slate-500">{cycleSuffix(selected.billing_cycle)}</span>
                    </div>
                    <button
                      onClick={() => {
                        downloadCalendarAlert(selected);
                        showToast('Downloaded .ics calendar alarm!');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-medium transition"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" /> Add to Calendar
                    </button>
                  </div>

                  {selected.status === 'active' && nowMs > 0 && (
                    <div className="p-3.5 rounded-2xl bg-slate-900 text-white flex items-center justify-between">
                      <span className="text-xs text-slate-300">Time remaining</span>
                      <span className="font-mono text-base font-bold">
                        {formatCountdown(getExpiryMs(selected) - nowMs)}
                      </span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-slate-500">Started</p>
                      <p className="font-semibold mt-0.5">{formatDate(selected.start_date)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-slate-500">Auto-Charge</p>
                      <p className="font-semibold text-rose-700 mt-0.5">{formatDate(selected.expiry_date, selected.expiry_time)}</p>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 col-span-2">
                      <p className="text-slate-500">Payment Method</p>
                      <p className="font-semibold mt-0.5">{selected.payment_method || 'Not specified'}</p>
                    </div>
                  </div>

                  {selected.cancel_notes && (
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs">
                      <p className="font-semibold text-blue-700 uppercase">How to Cancel</p>
                      <p className="text-slate-700 mt-1">{selected.cancel_notes}</p>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <BellRing className="w-3.5 h-3.5 text-blue-600" /> Scheduled Pre-Charge Alerts
                    </div>
                    {[...(selected.reminders || [])]
                      .sort((a, b) => b.days_before - a.days_before)
                      .map((r) => (
                        <div key={r.id} className="flex items-center justify-between p-3 rounded-xl border border-slate-200 text-xs">
                          <span>{r.days_before}d before • {formatDate(r.remind_on)}</span>
                          <span className={`px-2 py-0.5 rounded-full font-medium ${r.status === 'sent' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                            {r.status}
                          </span>
                        </div>
                      ))}
                  </div>
                </>
              )}
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex gap-2">
              <button
                onClick={() => handleToggleStatus(selected)}
                className={`flex-1 py-2.5 rounded-xl text-xs font-medium ${
                  selected.status === 'active'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-white border border-slate-300 text-slate-800'
                }`}
              >
                {selected.status === 'active' ? `Mark Cancelled (Save ${formatINR(selected.amount)})` : 'Reopen Trial'}
              </button>
              <button
                onClick={() => handleDelete(selected)}
                className={`px-3.5 py-2.5 rounded-xl text-xs font-medium transition ${
                  confirmDelete
                    ? 'bg-rose-600 text-white'
                    : 'bg-rose-50 hover:bg-rose-100 text-rose-700'
                }`}
              >
                {confirmDelete ? 'Confirm?' : 'Delete'}
              </button>
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 left-5 sm:left-auto z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-lg text-center sm:text-left">
          {toast}
        </div>
      )}
    </div>
  );
}
