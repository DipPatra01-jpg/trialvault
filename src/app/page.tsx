'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Cpu,
  CreditCard,
  Inbox,
  Mail,
  PlayCircle,
  Plus,
  ShoppingBag,
  Smartphone,
  Sparkles,
  TimerReset,
  UploadCloud,
  X,
  Clock,
  Search,
  ChevronRight,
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
  source: string;
  cancel_notes: string;
  status: 'active' | 'cancelled';
  reminders?: Reminder[];
};

const TODAY = () => new Date().toISOString().slice(0, 10);

function daysUntil(dateStr: string, todayStr: string) {
  if (!dateStr || !todayStr) return 0;
  const today = new Date(`${todayStr}T00:00:00`);
  const target = new Date(`${dateStr}T00:00:00`);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

function formatINR(num: number) {
  return `₹${Number(num || 0).toLocaleString('en-IN')}`;
}

function formatDate(dateStr: string) {
  if (!dateStr) return '-';
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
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

export default function TrialVaultPage() {
  const [trials, setTrials] = useState<Trial[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState('active');
  const [selected, setSelected] = useState<Trial | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [todayStr, setTodayStr] = useState('');

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState<'email' | 'upload'>('email');
  const [emailText, setEmailText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [form, setForm] = useState({
    title: '',
    category: 'ai_dev' as Trial['category'],
    amount: '',
    billing_cycle: 'monthly' as Trial['billing_cycle'],
    payment_method: '',
    start_date: '',
    expiry_date: '',
    cancel_notes: '',
    source: 'Forwarded Email',
  });

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  async function fetchTrials() {
    setLoading(true);
    try {
      const res = await fetch('/api/trials');
      const json = await res.json();
      if (res.ok && Array.isArray(json.data)) {
        setTrials(json.data);
        if (selected) {
          const updated = json.data.find((t: Trial) => t.id === selected.id) || null;
          setSelected(updated);
        }
      }
    } catch {
      showToast('Failed to load trials from Supabase.');
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    let active = true;
        queueMicrotask(() => {
      if (active) setTodayStr(TODAY());
    });
    async function load() {
      try {
        const res = await fetch('/api/trials');
        const json = await res.json();
        if (active && res.ok && Array.isArray(json.data)) {
          setTrials(json.data);
        }
      } catch {
        if (active) showToast('Failed to load trials from Supabase.');
      } finally {
        if (active) setLoading(false);
      }
    }

    load();
    return () => {
      active = false;
    };
  }, []);

  const kpis = useMemo(() => {
    const active = trials.filter((t) => t.status === 'active');
    const cancelled = trials.filter((t) => t.status === 'cancelled');
    const chargingSoon = todayStr
      ? active.filter((t) => {
          const d = daysUntil(t.expiry_date, todayStr);
          return d >= 0 && d <= 7;
        }).length
      : 0;
    const atRisk = active.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const saved = cancelled.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    return { activeCount: active.length, chargingSoon, atRisk, saved };
  }, [trials, todayStr]);

  const filteredTrials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return trials.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (category !== 'all' && t.category !== category) return false;
      if (
        q &&
        !(
          t.title.toLowerCase().includes(q) ||
          (t.payment_method || '').toLowerCase().includes(q)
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
      cancel_notes: '',
      source: 'Forwarded Email',
    });
    setEmailText('');
    setFile(null);
    setMode('email');
    setModalOpen(true);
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
        cancel_notes: d.cancel_notes || '',
        source: mode === 'upload' ? 'Uploaded Screenshot' : 'Forwarded Email',
      });
      showToast('Gemini extracted your trial details — review & save!');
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
      showToast(`Saved "${form.title}" with 7d/3d/1d reminders!`);
    } catch {
      showToast('Network error while saving.');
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
    const res = await fetch(`/api/trials/${trial.id}`, { method: 'DELETE' });
    if (res.ok) {
      setSelected(null);
      await fetchTrials();
      showToast('Trial deleted.');
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-sm">
              <TimerReset className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-semibold leading-tight">TrialVault</h1>
              <p className="text-[11px] text-slate-500 hidden sm:block">Free Trial &amp; Auto-Renewal Tracker</p>
            </div>
          </div>

          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition"
          >
            <Plus className="w-4 h-4" />
            Add Trial
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* KPIs */}
        <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Charging Soon (≤ 7d)</p>
              <p className="mt-1.5 text-3xl font-bold">{kpis.chargingSoon}</p>
              <p className="mt-1 text-xs text-amber-600 font-medium">Cancel before auto-debit</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Clock className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">Active Free Trials</p>
              <p className="mt-1.5 text-3xl font-bold">{kpis.activeCount}</p>
              <p className="mt-1 text-xs text-emerald-600 font-medium">Saved {formatINR(kpis.saved)} by cancelling</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex items-start justify-between">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase tracking-wide">At-Risk Auto-Charges</p>
              <p className="mt-1.5 text-3xl font-bold">{formatINR(kpis.atRisk)}</p>
              <p className="mt-1 text-xs text-rose-600 font-medium">If left uncancelled</p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
              <CreditCard className="w-5 h-5" />
            </div>
          </div>
        </section>

        {/* Filters */}
        <section className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by app, plan, or card/UPI..."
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

          <div className="flex items-center gap-2 flex-wrap">
            {[
              { id: 'all', label: 'All' },
              { id: 'ai_dev', label: 'AI & Dev Tools' },
              { id: 'streaming', label: 'Streaming' },
              { id: 'shopping', label: 'Shopping' },
              { id: 'apps', label: 'Apps & Fitness' },
            ].map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition ${
                  category === c.id
                    ? 'bg-blue-600 text-white'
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
            <span className="text-xs text-slate-500">{filteredTrials.length} trials</span>
          </div>

          {loading ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              Loading your trials from Supabase...
            </div>
          ) : filteredTrials.length === 0 ? (
            <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center">
              <Inbox className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">No trials tracked yet</p>
              <p className="text-xs text-slate-500 mt-1">Click &ldquo;Add Trial&rdquo; to paste an email or upload a screenshot.</p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTrials.map((trial) => {
                const meta = categoryMeta(trial.category);
                const Icon = meta.Icon;
                const diff = daysUntil(trial.expiry_date, todayStr);
                const badgeText =
                  trial.status === 'cancelled'
                    ? 'Cancelled (Saved)'
                    : diff < 0
                    ? `Charged ${Math.abs(diff)}d ago`
                    : diff === 0
                    ? 'Charges today'
                    : `${diff} days left`;
                const badgeCls =
                  trial.status === 'cancelled'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : diff <= 3
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : diff <= 7
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200';

                return (
                  <button
                    key={trial.id}
                    onClick={() => setSelected(trial)}
                    className="w-full text-left rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 p-4 shadow-sm transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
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
                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-xs text-slate-400 hidden md:inline">Ends {formatDate(trial.expiry_date)}</span>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${badgeCls}`}>{badgeText}</span>
                      <ChevronRight className="w-4 h-4 text-slate-400 hidden sm:block" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Add Trial Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[92vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">Add &amp; Extract Free Trial</h3>
                <p className="text-xs text-slate-500">Powered by Gemini AI + Supabase</p>
              </div>
              <button onClick={() => setModalOpen(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                <button
                  onClick={() => setMode('email')}
                  className={`py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 ${
                    mode === 'email' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" /> Paste Email
                </button>
                <button
                  onClick={() => setMode('upload')}
                  className={`py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 ${
                    mode === 'upload' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <UploadCloud className="w-3.5 h-3.5" /> Upload Screenshot
                </button>
              </div>

              {mode === 'email' ? (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    value={emailText}
                    onChange={(e) => setEmailText(e.target.value)}
                    placeholder="Paste your 'Welcome to your free trial' email here..."
                    className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl"
                  />
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 rounded-xl p-5 cursor-pointer hover:border-blue-400">
                  <UploadCloud className="w-6 h-6 text-blue-500 mb-1.5" />
                  <span className="text-xs font-medium text-slate-700">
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
                className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-300" />
                {extracting ? 'Extracting with Gemini...' : 'Extract Trial Details with AI'}
              </button>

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

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Amount (₹) *</label>
                    <input
                      type="number"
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

                <div className="grid grid-cols-2 gap-3">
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">Trial Ends On *</label>
                    <input
                      type="date"
                      required
                      value={form.expiry_date}
                      onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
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
                  <button type="submit" disabled={saving} className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium">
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
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex justify-end">
          <aside className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-blue-600 uppercase">{categoryMeta(selected.category).label}</p>
                <h3 className="text-base font-semibold truncate">{selected.title}</h3>
              </div>
              <button onClick={() => setSelected(null)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5">
              <div className="text-2xl font-bold">
                {formatINR(selected.amount)}
                <span className="text-xs font-medium text-slate-500">{cycleSuffix(selected.billing_cycle)}</span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Started</p>
                  <p className="font-semibold mt-0.5">{formatDate(selected.start_date)}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <p className="text-slate-500">Auto-Charge Date</p>
                  <p className="font-semibold text-rose-700 mt-0.5">{formatDate(selected.expiry_date)}</p>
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
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex gap-2">
              <button
                onClick={() => handleToggleStatus(selected)}
                className={`flex-1 py-2 rounded-xl text-xs font-medium ${
                  selected.status === 'active'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-white border border-slate-300 text-slate-800'
                }`}
              >
                {selected.status === 'active' ? `Mark Cancelled (Save ${formatINR(selected.amount)})` : 'Reopen Trial'}
              </button>
              <button
                onClick={() => handleDelete(selected)}
                className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium"
              >
                Delete
              </button>
            </div>
          </aside>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
