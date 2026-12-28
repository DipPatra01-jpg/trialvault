'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  Bell,
  BellOff,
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
  Settings,
  Sun,
  Moon,
  Monitor,
  Volume2,
  RotateCcw,
  PauseCircle,
  LayoutGrid,
  List,
  Rows3,
} from 'lucide-react';

type Category = 'ai_dev' | 'streaming' | 'shopping' | 'apps';
type BillingCycle = 'monthly' | 'yearly' | 'weekly';
type TrialStatus = 'active' | 'cancelled';
type ThemeMode = 'dark' | 'light' | 'system';
type ViewMode = 'tiles' | 'list' | 'blocks';

type AlertEntry = { count: number; lastSentMs: number };
type AlertTracker = Record<string, AlertEntry>;

interface Reminder {
  id?: string;
  days_before: number;
  status?: string;
  remind_on?: string;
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
  cancel_notes?: string | null;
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
  cancel_notes: string;
}

interface AppSettings {
  alertsEnabled: boolean;
  theme: ThemeMode;
  viewMode: ViewMode;
  pausedUntilMs: number;
  leadTimeMinutes: number;
  maxRepeats: number;
  repeatIntervalSec: number;
  osNotifications: boolean;
  inAppPopups: boolean;
  debitAlerts: boolean;
  soundEnabled: boolean;
  autoRefreshSec: number;
}

const SETTINGS_STORAGE_KEY = 'trialvault_settings_v1';
const SEEN_POPUPS_KEY = 'trialvault_seen_popups_v1';

const DEFAULT_SETTINGS: AppSettings = {
  alertsEnabled: true,
  theme: 'dark',
  viewMode: 'tiles',
  pausedUntilMs: 0,
  leadTimeMinutes: 2,
  maxRepeats: 1,
  repeatIntervalSec: 60,
  osNotifications: true,
  inAppPopups: true,
  debitAlerts: true,
  soundEnabled: false,
  autoRefreshSec: 30,
};

const CATEGORY_LABELS: Record<Category, string> = {
  ai_dev: 'AI & Dev Tools',
  streaming: 'Streaming',
  shopping: 'Shopping',
  apps: 'Apps & Utility',
};

const CATEGORY_COLORS_DARK: Record<Category, string> = {
  ai_dev: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  streaming: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  shopping: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  apps: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

const CATEGORY_COLORS_LIGHT: Record<Category, string> = {
  ai_dev: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  streaming: 'bg-rose-50 text-rose-700 border-rose-200',
  shopping: 'bg-amber-50 text-amber-700 border-amber-200',
  apps: 'bg-emerald-50 text-emerald-700 border-emerald-200',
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
  cancel_notes: '',
};

function getCancelText(trial: Trial): string {
  return trial.cancel_notes || trial.cancel_instructions || '';
}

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

function playAlertChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(523, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // ignore audio errors
  }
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

  const desc = (getCancelText(trial) || 'Cancel before auto-renewal.').replace(/\n/g, '\\n');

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
    `DESCRIPTION:${desc}`,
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

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [systemPrefersLight, setSystemPrefersLight] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [historyClearedToast, setHistoryClearedToast] = useState(false);

  const [notifPermission, setNotifPermission] = useState<string>('default');
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);
  const alertTrackerRef = useRef<AlertTracker>({});
  const seenLoadedRef = useRef(false);
  const seenLoadedRef = useRef(false);

  const [dismissedWarnIds, setDismissedWarnIds] = useState<string[]>([]);
  const [dismissedDebitIds, setDismissedDebitIds] = useState<string[]>([]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTrial, setEditingTrial] = useState<Trial | null>(null);
  const [selectedTrial, setSelectedTrial] = useState<Trial | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [rawEmail, setRawEmail] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const fetchTrials = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true);
    try {
      const res = await fetch('/api/trials', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to load trials');
      const data = await res.json();
      const list: Trial[] = Array.isArray(data)
        ? data
        : data.data ?? data.trials ?? [];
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

  useEffect(() => {
    let media: MediaQueryList | null = null;
    const onMediaChange = (e: MediaQueryListEvent) => setSystemPrefersLight(!e.matches);

    queueMicrotask(() => {
      setNowMs(Date.now());
      try {
        const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AppSettings>;
          setSettings({ ...DEFAULT_SETTINGS, ...parsed });
        }
      } catch {
        // ignore storage errors
      }

      try {
        const seenRaw = localStorage.getItem(SEEN_POPUPS_KEY);
        if (seenRaw) {
          const seen = JSON.parse(seenRaw) as { warn?: string[]; debit?: string[] };
          if (Array.isArray(seen.warn)) setDismissedWarnIds(seen.warn);
          if (Array.isArray(seen.debit)) setDismissedDebitIds(seen.debit);
        }
      } catch {
        // ignore storage errors
      }
      seenLoadedRef.current = true;

      if (typeof window !== 'undefined') {
        if ('Notification' in window) {
          setNotifPermission(Notification.permission);
        }
        if (window.matchMedia) {
          media = window.matchMedia('(prefers-color-scheme: dark)');
          setSystemPrefersLight(!media.matches);
          media.addEventListener('change', onMediaChange);
        }
      }
    });

    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then((reg) => {
          swRegRef.current = reg;
        })
        .catch(() => {
          // ignore sw error
        });
    }

    const tick = setInterval(() => setNowMs(Date.now()), 1000);
    return () => {
      clearInterval(tick);
      if (media) media.removeEventListener('change', onMediaChange);
    };
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      void fetchTrials(false);
    });
    if (settings.autoRefreshSec <= 0) return;
    const poll = setInterval(() => {
      void fetchTrials(true);
    }, settings.autoRefreshSec * 1000);
    return () => clearInterval(poll);
  }, [fetchTrials, settings.autoRefreshSec]);

  const sendOSNotification = useCallback(
    async (title: string, body: string, tag: string) => {
      if (settings.soundEnabled) playAlertChime();
      if (!settings.osNotifications) return;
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
          ('serviceWorker' in navigator ? await navigator.serviceWorker.ready : null);
        if (reg && 'showNotification' in reg) {
          await reg.showNotification(title, options);
        } else {
          new Notification(title, options);
        }
      } catch {
        try {
          new Notification(title, options);
        } catch {
          // ignore notification error
        }
      }
    },
    [settings.osNotifications, settings.soundEnabled]
  );

  useEffect(() => {
    if (!seenLoadedRef.current) return;
    try {
      localStorage.setItem(
        SEEN_POPUPS_KEY,
        JSON.stringify({ warn: dismissedWarnIds, debit: dismissedDebitIds })
      );
    } catch {
      // ignore storage errors
    }
  }, [dismissedWarnIds, dismissedDebitIds]);

  const isPaused = nowMs > 0 && settings.pausedUntilMs > nowMs;
  const alertsActive =
    notifPermission === 'granted' && settings.alertsEnabled && !isPaused;

  useEffect(() => {
    if (nowMs === 0 || !alertsActive) return;

    const leadMs = settings.leadTimeMinutes * 60 * 1000;
    const intervalMs = settings.repeatIntervalSec * 1000;

    for (const trial of trials) {
      if (trial.status !== 'active') continue;
      const expiryMs = getExpiryTimestamp(trial);
      if (!expiryMs) continue;
      const msLeft = expiryMs - nowMs;

      if (msLeft > 0 && msLeft <= leadMs) {
        const key = `${trial.id}:warn`;
        const entry: AlertEntry = alertTrackerRef.current[key] ?? {
          count: 0,
          lastSentMs: 0,
        };
        if (entry.count < settings.maxRepeats && nowMs - entry.lastSentMs >= intervalMs) {
          alertTrackerRef.current[key] = { count: entry.count + 1, lastSentMs: nowMs };
          void sendOSNotification(
            `⚠️ ${trial.title} ends in ${formatCountdown(msLeft)}!`,
            `Cancel now or ${formatINR(trial.amount)} will be debited from ${
              trial.payment_method || 'your account'
            }.`,
            `${key}-${entry.count + 1}`
          );
        }
      } else if (msLeft <= 0 && settings.debitAlerts) {
        const key = `${trial.id}:debited`;
        const entry: AlertEntry = alertTrackerRef.current[key] ?? {
          count: 0,
          lastSentMs: 0,
        };
        if (entry.count < settings.maxRepeats && nowMs - entry.lastSentMs >= intervalMs) {
          alertTrackerRef.current[key] = { count: entry.count + 1, lastSentMs: nowMs };
          void sendOSNotification(
            `💸 ${formatINR(trial.amount)} Debited — ${trial.title}`,
            `Not cancelled in time. ${formatINR(trial.amount)} has been debited from ${
              trial.payment_method || 'your account'
            }.`,
            `${key}-${entry.count + 1}`
          );
        }
      }
    }
  }, [
    nowMs,
    trials,
    alertsActive,
    settings.leadTimeMinutes,
    settings.maxRepeats,
    settings.repeatIntervalSec,
    settings.debitAlerts,
    sendOSNotification,
  ]);

  const handleToggleAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      alert('Your browser does not support notifications.');
      return;
    }

    if (notifPermission !== 'granted') {
      const perm = await Notification.requestPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        updateSettings({ alertsEnabled: true, pausedUntilMs: 0 });
        await sendOSNotification(
          'TrialVault Alerts Enabled',
          `You'll be alerted ${settings.leadTimeMinutes} min before expiry and if a trial gets debited.`,
          'trialvault-enabled'
        );
      }
      return;
    }

    if (isPaused) {
      updateSettings({ alertsEnabled: true, pausedUntilMs: 0 });
      return;
    }

    updateSettings({ alertsEnabled: !settings.alertsEnabled });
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
        cancel_notes: extracted.cancel_notes || extracted.cancel_instructions || '',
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
        cancel_notes: form.cancel_notes.trim() || null,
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
      cancel_notes: getCancelText(trial),
    });
    setRawEmail('');
    setErrorMsg('');
    setShowAddModal(true);
  };

  const isLight =
    settings.theme === 'light' || (settings.theme === 'system' && systemPrefersLight);
  const categoryColors = isLight ? CATEGORY_COLORS_LIGHT : CATEGORY_COLORS_DARK;

  const pageBg = isLight ? 'bg-slate-50 text-slate-900' : 'bg-zinc-950 text-zinc-100';
  const headerBg = isLight
    ? 'border-slate-200 bg-white/90'
    : 'border-zinc-800/80 bg-zinc-950/90';
  const surface = isLight
    ? 'border-slate-200 bg-white'
    : 'border-zinc-800 bg-zinc-900/70';
  const subText = isLight ? 'text-slate-500' : 'text-zinc-400';
  const btnSecondary = isLight
    ? 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
    : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:bg-zinc-800';
  const inputCls = isLight
    ? 'border-slate-300 bg-white text-slate-900 placeholder:text-slate-400'
    : 'border-zinc-700 bg-zinc-900 text-zinc-100 placeholder:text-zinc-500';
  const modalSurface = isLight
    ? 'border-slate-200 bg-white text-slate-900'
    : 'border-zinc-800 bg-zinc-950 text-zinc-100';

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

  const showPopupsNow = settings.alertsEnabled && settings.inAppPopups && !isPaused;
  const leadMs = settings.leadTimeMinutes * 60 * 1000;

  const urgentWarningPopup =
    nowMs > 0 && showPopupsNow
      ? activeTrials.find((t) => {
          const left = getExpiryTimestamp(t) - nowMs;
          return left > 0 && left <= leadMs && !dismissedWarnIds.includes(t.id);
        }) ?? null
      : null;

  const debitedPopup =
    nowMs > 0 && showPopupsNow && settings.debitAlerts
      ? debitedTrials.find((t) => !dismissedDebitIds.includes(t.id)) ?? null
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

  const renderStatusBadge = (trial: Trial, msLeft: number, isDebited: boolean, isUrgent: boolean, isCancelled: boolean) => {
    if (isDebited) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
          <Wallet className="h-3 w-3" />
          AUTO-DEBITED
        </span>
      );
    }
    if (isCancelled) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-500">
          <CheckCircle2 className="h-3 w-3" />
          Cancelled
        </span>
      );
    }
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
          isUrgent
            ? 'bg-amber-500 text-zinc-950'
            : isLight
            ? 'bg-slate-100 text-slate-700'
            : 'bg-zinc-800 text-zinc-200'
        }`}
      >
        <Clock className="h-3 w-3" />
        {nowMs > 0 ? formatCountdown(msLeft) : '—'}
      </span>
    );
  };

  const renderActions = (trial: Trial, isDebited: boolean, isCancelled: boolean, compact = false) => (
    <div
      className={`flex items-center gap-1.5 ${compact ? '' : `mt-4 border-t pt-3 ${isLight ? 'border-slate-200' : 'border-zinc-800/80'}`}`}
      onClick={(e) => e.stopPropagation()}
    >
      {!isCancelled ? (
        <button
          onClick={() => void handleToggleStatus(trial, 'cancelled')}
          className={`${compact ? 'px-2.5' : 'flex-1'} rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-1.5 text-xs font-semibold text-emerald-500 hover:bg-emerald-500/20`}
        >
          {compact ? 'Cancel' : isDebited ? 'Mark Refunded / Cancelled' : 'Mark Cancelled'}
        </button>
      ) : (
        <button
          onClick={() => void handleToggleStatus(trial, 'active')}
          className={`${compact ? 'px-2.5' : 'flex-1'} rounded-lg border py-1.5 text-xs font-medium ${btnSecondary}`}
        >
          {compact ? 'Restore' : 'Restore Active'}
        </button>
      )}

      <button
        onClick={() => openEdit(trial)}
        className={`rounded-lg border p-1.5 ${btnSecondary}`}
        title="Edit trial"
      >
        <Edit3 className="h-3.5 w-3.5" />
      </button>

      <button
        onClick={() => downloadICS(trial)}
        className={`rounded-lg border p-1.5 ${btnSecondary}`}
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
          className={`rounded-lg border p-1.5 text-red-500 hover:bg-red-500/10 ${
            isLight ? 'border-slate-200 bg-slate-100' : 'border-zinc-700 bg-zinc-800'
          }`}
          title="Delete trial"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );

  return (
    <div className={`min-h-screen transition-colors ${pageBg}`}>
      <header className={`sticky top-0 z-30 border-b backdrop-blur ${headerBg}`}>
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-500">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight">TrialVault</h1>
              <p className={`text-xs ${subText}`}>Free trial & auto-renewal tracker</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => void fetchTrials(false)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium ${btnSecondary}`}
              title="Refresh trials"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              onClick={() => void handleToggleAlerts()}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                notifPermission !== 'granted'
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25'
                  : isPaused
                  ? 'border-orange-500/40 bg-orange-500/15 text-orange-500 hover:bg-orange-500/25'
                  : settings.alertsEnabled
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25'
                  : 'border-red-500/40 bg-red-500/10 text-red-500 hover:bg-red-500/20'
              }`}
              title="Click to toggle alerts on or off"
            >
              {notifPermission !== 'granted' ? (
                <>
                  <Bell className="h-3.5 w-3.5" />
                  Enable Alerts
                </>
              ) : isPaused ? (
                <>
                  <PauseCircle className="h-3.5 w-3.5" />
                  Paused ({formatCountdown(settings.pausedUntilMs - nowMs)})
                </>
              ) : settings.alertsEnabled ? (
                <>
                  <BellRing className="h-3.5 w-3.5" />
                  Alerts On
                </>
              ) : (
                <>
                  <BellOff className="h-3.5 w-3.5" />
                  Alerts Off
                </>
              )}
            </button>

            <button
              onClick={() => setShowSettingsModal(true)}
              className={`inline-flex items-center justify-center rounded-lg border p-2 transition ${btnSecondary}`}
              title="Settings"
              aria-label="Open Settings"
            >
              <Settings className="h-4 w-4" />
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

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {(isPaused || (notifPermission === 'granted' && !settings.alertsEnabled)) && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              isLight
                ? 'border-amber-200 bg-amber-50 text-amber-800'
                : 'border-amber-500/30 bg-amber-950/30 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-2 font-medium">
              {isPaused ? (
                <>
                  <PauseCircle className="h-4 w-4" />
                  Alerts are paused for {formatCountdown(settings.pausedUntilMs - nowMs)}.
                </>
              ) : (
                <>
                  <BellOff className="h-4 w-4" />
                  Notifications are turned off. Click &ldquo;Alerts Off&rdquo; to turn them back on.
                </>
              )}
            </span>
            <button
              onClick={() => updateSettings({ alertsEnabled: true, pausedUntilMs: 0 })}
              className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-zinc-950 hover:bg-amber-400"
            >
              Resume Alerts
            </button>
          </div>
        )}

        {debitedTrials.length > 0 && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 ${
              isLight
                ? 'border-red-300 bg-red-50 text-red-900'
                : 'border-red-500/50 bg-red-950/50 text-red-100'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/20 text-red-500">
                <Wallet className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-bold">
                  {formatINR(totalDebited)} debited from your account ({debitedTrials.length}{' '}
                  {debitedTrials.length === 1 ? 'trial' : 'trials'} not cancelled on time)
                </p>
                <p className="text-xs opacity-80">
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

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className={`rounded-2xl border p-4 ${surface}`}>
            <p className={`text-xs ${subText}`}>Active Trials</p>
            <p className="mt-1 text-2xl font-bold">{upcomingActiveTrials.length}</p>
          </div>
          <div className={`rounded-2xl border p-4 ${surface}`}>
            <p className={`text-xs ${subText}`}>At Risk</p>
            <p className="mt-1 text-2xl font-bold text-amber-500">{formatINR(totalAtRisk)}</p>
          </div>
          <div
            className={`rounded-2xl border p-4 ${
              isLight ? 'border-red-200 bg-red-50/70' : 'border-red-900/60 bg-red-950/25'
            }`}
          >
            <p className={`text-xs ${isLight ? 'text-red-700' : 'text-red-300/80'}`}>
              Debited (Missed)
            </p>
            <p className="mt-1 text-2xl font-bold text-red-500">{formatINR(totalDebited)}</p>
          </div>
          <div className={`rounded-2xl border p-4 ${surface}`}>
            <p className={`text-xs ${subText}`}>Cancelled & Safe</p>
            <p className="mt-1 text-2xl font-bold text-emerald-500">{cancelledTrials.length}</p>
          </div>
        </div>

        {/* Filter Tabs + View Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3">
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
                    : `border ${btnSecondary}`
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            className={`inline-flex items-center gap-1 rounded-xl border p-1 ${surface}`}
            role="group"
            aria-label="Choose view type"
          >
            {(
              [
                { key: 'tiles', label: 'Tiles', icon: LayoutGrid },
                { key: 'list', label: 'List', icon: List },
                { key: 'blocks', label: 'Blocks', icon: Rows3 },
              ] as const
            ).map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => updateSettings({ viewMode: key })}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                  settings.viewMode === key
                    ? 'bg-indigo-600 text-white'
                    : `${subText} hover:bg-zinc-500/10`
                }`}
                title={`${label} view`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <div className={`rounded-2xl border p-12 text-center text-sm ${surface} ${subText}`}>
            Loading your trials…
          </div>
        ) : filteredTrials.length === 0 ? (
          <div className={`rounded-2xl border border-dashed p-12 text-center ${surface}`}>
            <p className="text-sm font-medium">No trials in this view</p>
            <p className={`mt-1 text-xs ${subText}`}>
              Add a trial manually or wait for Gmail Auto-Sync.
            </p>
          </div>
        ) : settings.viewMode === 'list' ? (
          /* LIST VIEW */
          <div className={`divide-y overflow-hidden rounded-2xl border ${surface} ${isLight ? 'divide-slate-200' : 'divide-zinc-800/80'}`}>
            {filteredTrials.map((trial) => {
              const expiryMs = getExpiryTimestamp(trial);
              const msLeft = nowMs > 0 ? expiryMs - nowMs : 1;
              const isDebited = trial.status === 'active' && nowMs > 0 && msLeft <= 0;
              const isUrgent =
                trial.status === 'active' && nowMs > 0 && msLeft > 0 && msLeft <= leadMs;
              const isCancelled = trial.status === 'cancelled';

              return (
                <div
                  key={trial.id}
                  onClick={() => setSelectedTrial(trial)}
                  className={`flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 transition ${
                    isDebited
                      ? isLight
                        ? 'bg-red-50/70 hover:bg-red-50'
                        : 'bg-red-950/20 hover:bg-red-950/35'
                      : isUrgent
                      ? isLight
                        ? 'bg-amber-50 hover:bg-amber-100/70'
                        : 'bg-amber-950/20 hover:bg-amber-950/35'
                      : isCancelled
                      ? 'opacity-70 hover:opacity-100'
                      : isLight
                      ? 'hover:bg-slate-50'
                      : 'hover:bg-zinc-900'
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${
                        categoryColors[trial.category] || categoryColors.apps
                      }`}
                    >
                      {CATEGORY_LABELS[trial.category] || 'Apps'}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold">{trial.title}</p>
                      <p className={`truncate text-xs ${subText}`}>
                        {formatDisplayDate(trial.expiry_date)} at{' '}
                        {formatDisplayTime(trial.expiry_time)}
                        {trial.payment_method ? ` • ${trial.payment_method}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm font-extrabold">
                      {formatINR(trial.amount)}
                      <span className={`text-[11px] font-normal ${subText}`}>
                        {CYCLE_SHORT[trial.billing_cycle] || '/mo'}
                      </span>
                    </span>
                    {renderStatusBadge(trial, msLeft, isDebited, isUrgent, isCancelled)}
                    {renderActions(trial, isDebited, isCancelled, true)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : settings.viewMode === 'blocks' ? (
          /* CONTENT BLOCKS VIEW */
          <div className="space-y-4">
            {filteredTrials.map((trial) => {
              const expiryMs = getExpiryTimestamp(trial);
              const msLeft = nowMs > 0 ? expiryMs - nowMs : 1;
              const isDebited = trial.status === 'active' && nowMs > 0 && msLeft <= 0;
              const isUrgent =
                trial.status === 'active' && nowMs > 0 && msLeft > 0 && msLeft <= leadMs;
              const isCancelled = trial.status === 'cancelled';

              return (
                <div
                  key={trial.id}
                  onClick={() => setSelectedTrial(trial)}
                  className={`cursor-pointer rounded-2xl border p-5 transition ${
                    isDebited
                      ? isLight
                        ? 'border-red-400 bg-red-50'
                        : 'border-red-500/60 bg-red-950/30'
                      : isUrgent
                      ? isLight
                        ? 'border-amber-500 bg-amber-50'
                        : 'border-amber-400/80 bg-amber-950/30'
                      : isCancelled
                      ? `${surface} opacity-75`
                      : `${surface} hover:border-indigo-500/50`
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                            categoryColors[trial.category] || categoryColors.apps
                          }`}
                        >
                          {CATEGORY_LABELS[trial.category] || 'Apps'}
                        </span>
                        {renderStatusBadge(trial, msLeft, isDebited, isUrgent, isCancelled)}
                        {trial.source && (
                          <span className={`text-[11px] ${subText}`}>{trial.source}</span>
                        )}
                      </div>
                      <h3 className="text-lg font-bold">{trial.title}</h3>
                    </div>

                    <div className="text-right">
                      <p className="text-2xl font-extrabold">
                        {formatINR(trial.amount)}
                        <span className={`ml-0.5 text-xs font-medium ${subText}`}>
                          {CYCLE_SHORT[trial.billing_cycle] || '/mo'}
                        </span>
                      </p>
                      <p className={`text-xs ${subText}`}>
                        {isDebited
                          ? `Missed ${formatAgo(Math.abs(msLeft))}`
                          : `Auto-charge ${formatDisplayDate(trial.expiry_date)}`}
                      </p>
                    </div>
                  </div>

                  <div className={`mt-4 grid gap-3 rounded-xl border p-3.5 text-xs sm:grid-cols-3 ${surface}`}>
                    <div>
                      <p className={subText}>Started</p>
                      <p className="mt-0.5 font-semibold">
                        {formatDisplayDate(trial.start_date)}
                      </p>
                    </div>
                    <div>
                      <p className={subText}>End Date & Time</p>
                      <p className="mt-0.5 font-semibold">
                        {formatDisplayDate(trial.expiry_date)} at{' '}
                        {formatDisplayTime(trial.expiry_time)}
                      </p>
                    </div>
                    <div>
                      <p className={subText}>Payment Method</p>
                      <p className="mt-0.5 font-semibold">
                        {trial.payment_method || '—'}
                      </p>
                    </div>
                  </div>

                  {getCancelText(trial) && (
                    <div className={`mt-3 rounded-xl border p-3 text-xs leading-relaxed ${surface}`}>
                      <p className={`mb-1 font-semibold uppercase tracking-wide text-[10px] ${subText}`}>
                        How to Cancel
                      </p>
                      <p>{getCancelText(trial)}</p>
                    </div>
                  )}

                  {renderActions(trial, isDebited, isCancelled, false)}
                </div>
              );
            })}
          </div>
        ) : (
          /* TILES VIEW (DEFAULT) */
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {filteredTrials.map((trial) => {
              const expiryMs = getExpiryTimestamp(trial);
              const msLeft = nowMs > 0 ? expiryMs - nowMs : 1;
              const isDebited = trial.status === 'active' && nowMs > 0 && msLeft <= 0;
              const isUrgent =
                trial.status === 'active' && nowMs > 0 && msLeft > 0 && msLeft <= leadMs;
              const isCancelled = trial.status === 'cancelled';

              return (
                <div
                  key={trial.id}
                  onClick={() => setSelectedTrial(trial)}
                  className={`cursor-pointer rounded-2xl border p-4 transition ${
                    isDebited
                      ? isLight
                        ? 'border-red-400 bg-red-50 hover:border-red-500'
                        : 'border-red-500/60 bg-red-950/30 hover:border-red-400'
                      : isUrgent
                      ? isLight
                        ? 'animate-pulse border-amber-500 bg-amber-50'
                        : 'animate-pulse border-amber-400/80 bg-amber-950/30'
                      : isCancelled
                      ? `${surface} opacity-75`
                      : `${surface} hover:border-indigo-500/50`
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        categoryColors[trial.category] || categoryColors.apps
                      }`}
                    >
                      {CATEGORY_LABELS[trial.category] || 'Apps'}
                    </span>
                    {renderStatusBadge(trial, msLeft, isDebited, isUrgent, isCancelled)}
                  </div>

                  <div className="mt-3">
                    <h3 className="text-base font-bold">{trial.title}</h3>
                    <p className="mt-0.5 text-lg font-extrabold">
                      {formatINR(trial.amount)}
                      <span className={`ml-0.5 text-xs font-medium ${subText}`}>
                        {CYCLE_SHORT[trial.billing_cycle] || '/mo'}
                      </span>
                    </p>
                  </div>

                  {isDebited ? (
                    <div
                      className={`mt-3 rounded-xl border p-2.5 text-xs ${
                        isLight
                          ? 'border-red-200 bg-red-100/70 text-red-900'
                          : 'border-red-500/40 bg-red-950/60 text-red-200'
                      }`}
                    >
                      <p className="font-semibold">
                        {formatINR(trial.amount)} debited from{' '}
                        {trial.payment_method || 'your account'}
                      </p>
                      <p className="mt-0.5 opacity-80">
                        Missed deadline {formatAgo(Math.abs(msLeft))} (
                        {formatDisplayDate(trial.expiry_date)} at{' '}
                        {formatDisplayTime(trial.expiry_time)})
                      </p>
                    </div>
                  ) : (
                    <div className={`mt-3 space-y-1 text-xs ${subText}`}>
                      <p>
                        Auto-charge:{' '}
                        <span className={isLight ? 'font-medium text-slate-800' : 'text-zinc-200'}>
                          {formatDisplayDate(trial.expiry_date)} at{' '}
                          {formatDisplayTime(trial.expiry_time)}
                        </span>
                      </p>
                      {trial.payment_method && (
                        <p className="flex items-center gap-1.5">
                          <CreditCard className="h-3.5 w-3.5 opacity-70" />
                          <span className="truncate">{trial.payment_method}</span>
                        </p>
                      )}
                    </div>
                  )}

                  {renderActions(trial, isDebited, isCancelled, false)}
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Settings Modal */}
      {showSettingsModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className={`max-h-[90vh] w-full max-w-md space-y-5 overflow-y-auto rounded-2xl border p-6 ${modalSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-indigo-500" />
                <h2 className="text-lg font-bold">Settings</h2>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className={`rounded-lg p-1 ${subText} hover:bg-zinc-500/15`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                Theme
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 'light', label: 'Light', icon: Sun },
                    { value: 'dark', label: 'Dark', icon: Moon },
                    { value: 'system', label: 'System', icon: Monitor },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    onClick={() => updateSettings({ theme: value })}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition ${
                      settings.theme === value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : btnSecondary
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                Default Layout View
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: 'tiles', label: 'Tiles', icon: LayoutGrid },
                    { value: 'list', label: 'List', icon: List },
                    { value: 'blocks', label: 'Blocks', icon: Rows3 },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <button
                    key={value}
                    onClick={() => updateSettings({ viewMode: value })}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition ${
                      settings.viewMode === value
                        ? 'border-indigo-500 bg-indigo-600 text-white'
                        : btnSecondary
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                Pause Alerts
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {[
                  { hours: 0, label: 'Off' },
                  { hours: 1, label: '1h' },
                  { hours: 3, label: '3h' },
                  { hours: 8, label: '8h' },
                  { hours: 24, label: '24h' },
                ].map(({ hours, label }) => {
                  const isActivePause = hours === 0 && !isPaused;
                  return (
                    <button
                      key={hours}
                      onClick={() =>
                        updateSettings({
                          pausedUntilMs: hours === 0 ? 0 : Date.now() + hours * 3600 * 1000,
                        })
                      }
                      className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                        isActivePause
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                          : btnSecondary
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {isPaused && (
                <p className="text-[11px] text-amber-500">
                  Paused for {formatCountdown(settings.pausedUntilMs - nowMs)}.
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className={`mb-1 block font-medium ${subText}`}>
                  Warn Before Expiry
                </label>
                <select
                  value={settings.leadTimeMinutes}
                  onChange={(e) =>
                    updateSettings({ leadTimeMinutes: Number(e.target.value) })
                  }
                  className={`w-full rounded-lg border px-2.5 py-2 ${inputCls}`}
                >
                  <option value={1}>1 minute before</option>
                  <option value={2}>2 minutes before</option>
                  <option value={5}>5 minutes before</option>
                  <option value={15}>15 minutes before</option>
                  <option value={60}>1 hour before</option>
                  <option value={1440}>1 day before</option>
                </select>
              </div>

              <div>
                <label className={`mb-1 block font-medium ${subText}`}>
                  Auto-Sync Interval
                </label>
                <select
                  value={settings.autoRefreshSec}
                  onChange={(e) =>
                    updateSettings({ autoRefreshSec: Number(e.target.value) })
                  }
                  className={`w-full rounded-lg border px-2.5 py-2 ${inputCls}`}
                >
                  <option value={15}>Every 15 sec</option>
                  <option value={30}>Every 30 sec</option>
                  <option value={60}>Every 1 min</option>
                  <option value={300}>Every 5 min</option>
                  <option value={0}>Manual only</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className={`mb-1 block font-medium ${subText}`}>
                  Repeat Alert Count
                </label>
                <select
                  value={settings.maxRepeats}
                  onChange={(e) =>
                    updateSettings({ maxRepeats: Number(e.target.value) })
                  }
                  className={`w-full rounded-lg border px-2.5 py-2 ${inputCls}`}
                >
                  <option value={1}>1 time (once)</option>
                  <option value={2}>2 times</option>
                  <option value={3}>3 times</option>
                  <option value={5}>5 times</option>
                </select>
              </div>

              <div>
                <label className={`mb-1 block font-medium ${subText}`}>
                  Repeat Every
                </label>
                <select
                  value={settings.repeatIntervalSec}
                  onChange={(e) =>
                    updateSettings({ repeatIntervalSec: Number(e.target.value) })
                  }
                  className={`w-full rounded-lg border px-2.5 py-2 ${inputCls}`}
                >
                  <option value={30}>30 seconds</option>
                  <option value={60}>1 minute</option>
                  <option value={300}>5 minutes</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5 text-xs">
              <label className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                Alert Channels
              </label>

              {(
                [
                  {
                    key: 'osNotifications',
                    label: 'OS notifications (over other apps)',
                    icon: BellRing,
                  },
                  {
                    key: 'inAppPopups',
                    label: 'In-app urgent popup banners',
                    icon: AlertTriangle,
                  },
                  {
                    key: 'debitAlerts',
                    label: 'Alert when money is debited',
                    icon: Wallet,
                  },
                  {
                    key: 'soundEnabled',
                    label: 'Play alert chime sound',
                    icon: Volume2,
                  },
                ] as const
              ).map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => updateSettings({ [key]: !settings[key] })}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                    isLight
                      ? 'border-slate-200 bg-slate-50 hover:bg-slate-100'
                      : 'border-zinc-800 bg-zinc-900/60 hover:bg-zinc-900'
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium">
                    <Icon className="h-4 w-4 text-indigo-500" />
                    {label}
                  </span>
                  <span
                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition ${
                      settings[key] ? 'bg-indigo-600' : 'bg-zinc-500/40'
                    }`}
                  >
                    <span
                      className={`mt-0.5 inline-block h-4 w-4 transform rounded-full bg-white transition ${
                        settings[key] ? 'translate-x-4.5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-zinc-500/20 pt-4 text-xs">
              <button
                type="button"
                onClick={() =>
                  void sendOSNotification(
                    'TrialVault Test Alert',
                    'Your notification settings and sound are working!',
                    `trialvault-test-${Date.now()}`
                  )
                }
                className="flex-1 rounded-lg bg-indigo-600 py-2 font-semibold text-white hover:bg-indigo-500"
              >
                Send Test Alert
              </button>
              <button
                type="button"
                onClick={() => {
                  alertTrackerRef.current = {};
                  setDismissedWarnIds([]);
                  setDismissedDebitIds([]);
                  setHistoryClearedToast(true);
                  setTimeout(() => setHistoryClearedToast(false), 2000);
                }}
                className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 font-semibold ${btnSecondary}`}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {historyClearedToast ? 'Cleared!' : 'Re-arm Alerts'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSettings(DEFAULT_SETTINGS);
                try {
                  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
                } catch {
                  // ignore storage errors
                }
              }}
              className={`w-full text-center text-[11px] font-medium hover:underline ${subText}`}
            >
              Reset all settings to default
            </button>
          </div>
        </div>
      )}

      {/* Money Debited Popup */}
      {debitedPopup && (
        <div
          className={`fixed bottom-5 right-5 z-50 w-[calc(100%-2.5rem)] max-w-sm rounded-2xl border-2 border-red-500 p-4 shadow-2xl ${
            isLight
              ? 'bg-white text-slate-900 shadow-red-200'
              : 'bg-zinc-950 text-zinc-100 shadow-red-950/80'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-red-500">
              <Wallet className="h-5 w-5" />
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Money Debited!
              </span>
            </div>
            <button
              onClick={() =>
                setDismissedDebitIds((prev) => [...prev, debitedPopup.id])
              }
              className={`rounded-lg p-1 ${subText} hover:bg-zinc-500/15`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm">
            <span className="font-bold text-red-500">{formatINR(debitedPopup.amount)}</span> has
            been debited from{' '}
            <span className="font-semibold">
              {debitedPopup.payment_method || 'your account'}
            </span>{' '}
            because <span className="font-semibold">{debitedPopup.title}</span> was not cancelled
            before {formatDisplayTime(debitedPopup.expiry_time)}.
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
                setDismissedDebitIds((prev) => [...prev, debitedPopup.id]);
              }}
              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${btnSecondary}`}
            >
              Details
            </button>
          </div>
        </div>
      )}

      {/* Urgent Warning Popup */}
      {!debitedPopup && urgentWarningPopup && (
        <div
          className={`fixed bottom-5 right-5 z-50 w-[calc(100%-2.5rem)] max-w-sm animate-bounce rounded-2xl border-2 border-amber-400 p-4 shadow-2xl ${
            isLight
              ? 'bg-white text-slate-900 shadow-amber-200'
              : 'bg-zinc-950 text-zinc-100 shadow-amber-950/70'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-500">
              <AlertTriangle className="h-5 w-5" />
              <span className="text-sm font-extrabold uppercase tracking-wide">
                Cancel Now!
              </span>
            </div>
            <button
              onClick={() =>
                setDismissedWarnIds((prev) => [...prev, urgentWarningPopup.id])
              }
              className={`rounded-lg p-1 ${subText} hover:bg-zinc-500/15`}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="mt-2 text-sm">
            <span className="font-bold">{urgentWarningPopup.title}</span> expires in{' '}
            <span className="font-bold text-amber-500">
              {formatCountdown(getExpiryTimestamp(urgentWarningPopup) - nowMs)}
            </span>
            . Cancel now or{' '}
            <span className="font-bold text-red-500">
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
              className={`rounded-lg border px-3 py-2 text-xs font-semibold ${btnSecondary}`}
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
            className={`h-full w-full max-w-md space-y-5 overflow-y-auto border-l p-6 ${modalSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                    categoryColors[selectedTrial.category] || categoryColors.apps
                  }`}
                >
                  {CATEGORY_LABELS[selectedTrial.category] || 'Apps'}
                </span>
                <h2 className="mt-2 text-xl font-bold">{selectedTrial.title}</h2>
                <p className="text-lg font-extrabold text-indigo-500">
                  {formatINR(selectedTrial.amount)}
                  <span className={`text-xs font-normal ${subText}`}>
                    {CYCLE_SHORT[selectedTrial.billing_cycle] || '/mo'}
                  </span>
                </p>
              </div>
              <button
                onClick={() => setSelectedTrial(null)}
                className={`rounded-lg border p-1.5 ${btnSecondary}`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedTrial.status === 'active' &&
              nowMs > 0 &&
              getExpiryTimestamp(selectedTrial) - nowMs <= 0 && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    isLight
                      ? 'border-red-300 bg-red-50 text-red-900'
                      : 'border-red-500/60 bg-red-950/50 text-red-200'
                  }`}
                >
                  <p className="flex items-center gap-2 font-bold text-red-500">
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

            <div className={`grid grid-cols-2 gap-3 rounded-xl border p-4 text-xs ${surface}`}>
              <div>
                <p className={subText}>Started</p>
                <p className="mt-0.5 font-semibold">
                  {formatDisplayDate(selectedTrial.start_date)}
                </p>
              </div>
              <div>
                <p className={subText}>Auto-Charge Date</p>
                <p className="mt-0.5 font-semibold">
                  {formatDisplayDate(selectedTrial.expiry_date)} at{' '}
                  {formatDisplayTime(selectedTrial.expiry_time)}
                </p>
              </div>
              <div>
                <p className={subText}>Payment Method</p>
                <p className="mt-0.5 font-semibold">{selectedTrial.payment_method || '—'}</p>
              </div>
              <div>
                <p className={subText}>Source</p>
                <p className="mt-0.5 font-semibold">{selectedTrial.source || 'Manual'}</p>
              </div>
            </div>

            <div>
              <h3 className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                How to Cancel
              </h3>
              <p className={`mt-1.5 rounded-xl border p-3.5 text-sm leading-relaxed ${surface}`}>
                {getCancelText(selectedTrial) || 'No cancellation instructions saved yet.'}
              </p>
            </div>

            {selectedTrial.reminders && selectedTrial.reminders.length > 0 && (
              <div>
                <h3 className={`text-xs font-semibold uppercase tracking-wide ${subText}`}>
                  Scheduled Pre-Charge Alerts
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedTrial.reminders.map((r, i) => (
                    <div
                      key={r.id || i}
                      className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${surface}`}
                    >
                      <span>
                        {r.days_before}d before
                        {r.remind_on ? ` • ${formatDisplayDate(r.remind_on)}` : ''}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] ${
                          isLight ? 'bg-slate-200 text-slate-700' : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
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
                className={`flex-1 rounded-lg border py-2 text-xs font-semibold ${btnSecondary}`}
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
            className={`max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-2xl border p-6 ${modalSurface}`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {editingTrial ? 'Edit Trial' : 'Add Trial'}
              </h2>
              <button
                onClick={() => setShowAddModal(false)}
                className={`rounded-lg p-1 ${subText} hover:bg-zinc-500/15`}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!editingTrial && (
              <div
                className={`space-y-2 rounded-xl border p-3.5 ${
                  isLight
                    ? 'border-indigo-200 bg-indigo-50'
                    : 'border-indigo-500/30 bg-indigo-950/20'
                }`}
              >
                <label className="text-xs font-semibold text-indigo-500">
                  Paste trial email to auto-fill with AI
                </label>
                <textarea
                  rows={3}
                  value={rawEmail}
                  onChange={(e) => setRawEmail(e.target.value)}
                  placeholder="Paste confirmation email text here..."
                  className={`w-full rounded-lg border p-2.5 text-xs focus:border-indigo-500 focus:outline-none ${inputCls}`}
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
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-500">
                A trial named <strong>{form.title}</strong> already exists.
              </div>
            )}

            {errorMsg && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                {errorMsg}
              </div>
            )}

            <form onSubmit={(e) => void handleSave(e)} className="space-y-3 text-xs">
              <div>
                <label className={`mb-1 block ${subText}`}>Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className={`w-full rounded-lg border px-3 py-2 ${inputCls}`}
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={`mb-1 block ${subText}`}>Category</label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm({ ...form, category: e.target.value as Category })
                    }
                    className={`w-full rounded-lg border px-2 py-2 ${inputCls}`}
                  >
                    <option value="ai_dev">AI & Dev Tools</option>
                    <option value="streaming">Streaming</option>
                    <option value="shopping">Shopping</option>
                    <option value="apps">Apps & Utility</option>
                  </select>
                </div>
                <div>
                  <label className={`mb-1 block ${subText}`}>Amount (₹) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) => setForm({ ...form, amount: e.target.value })}
                    className={`w-full rounded-lg border px-3 py-2 ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`mb-1 block ${subText}`}>Cycle</label>
                  <select
                    value={form.billing_cycle}
                    onChange={(e) =>
                      setForm({ ...form, billing_cycle: e.target.value as BillingCycle })
                    }
                    className={`w-full rounded-lg border px-2 py-2 ${inputCls}`}
                  >
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className={`mb-1 block ${subText}`}>Start Date</label>
                  <input
                    type="date"
                    value={form.start_date}
                    onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                    className={`w-full rounded-lg border px-2 py-2 ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`mb-1 block ${subText}`}>End Date *</label>
                  <input
                    required
                    type="date"
                    value={form.expiry_date}
                    onChange={(e) => setForm({ ...form, expiry_date: e.target.value })}
                    className={`w-full rounded-lg border px-2 py-2 ${inputCls}`}
                  />
                </div>
                <div>
                  <label className={`mb-1 block ${subText}`}>End Time</label>
                  <input
                    type="time"
                    value={form.expiry_time}
                    onChange={(e) => setForm({ ...form, expiry_time: e.target.value })}
                    className={`w-full rounded-lg border px-2 py-2 ${inputCls}`}
                  />
                </div>
              </div>

              <div>
                <label className={`mb-1 block ${subText}`}>Payment Method</label>
                <input
                  value={form.payment_method}
                  onChange={(e) => setForm({ ...form, payment_method: e.target.value })}
                  placeholder="e.g., HDFC Visa ••4219 or UPI Autopay"
                  className={`w-full rounded-lg border px-3 py-2 ${inputCls}`}
                />
              </div>

              <div>
                <label className={`mb-1 block ${subText}`}>How to Cancel</label>
                <textarea
                  rows={2}
                  value={form.cancel_notes}
                  onChange={(e) =>
                    setForm({ ...form, cancel_notes: e.target.value })
                  }
                  className={`w-full rounded-lg border px-3 py-2 ${inputCls}`}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className={`rounded-lg border px-4 py-2 font-semibold ${btnSecondary}`}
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
