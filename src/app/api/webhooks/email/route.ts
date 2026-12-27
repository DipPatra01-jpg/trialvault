import { NextResponse } from 'next/server';
import { extractTrialDetails } from '@/lib/gemini';
import { supabaseAdmin } from '@/lib/supabase';

function subtractDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

// POST /api/webhooks/email?secret=YOUR_WEBHOOK_SECRET
export async function POST(req: Request) {
  try {
    const url = new URL(req.url);
    const secret = url.searchParams.get('secret') || req.headers.get('x-webhook-secret');

    if (!process.env.WEBHOOK_SECRET || secret !== process.env.WEBHOOK_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const subject = body.subject || '';
    const sender = body.from || '';
    const text = body.text || body.body || '';

    const combinedText = [`From: ${sender}`, `Subject: ${subject}`, text]
      .filter(Boolean)
      .join('\n');

    if (!combinedText.trim()) {
      return NextResponse.json({ error: 'Empty email payload.' }, { status: 400 });
    }

    // 1. Extract with Gemini (dates, time, amount, smart category)
    const extracted = await extractTrialDetails({ text: combinedText });

    // 2. Save trial to Supabase
    const { data: trial, error: trialErr } = await supabaseAdmin
      .from('trials')
      .insert({
        title: extracted.title,
        category: extracted.category,
        amount: Number(extracted.amount || 0),
        billing_cycle: extracted.billing_cycle || 'monthly',
        payment_method: extracted.payment_method || '',
        start_date: extracted.start_date,
        expiry_date: extracted.expiry_date,
        expiry_time: extracted.expiry_time || '23:59',
        source: 'Gmail Auto-Sync',
        cancel_notes: extracted.cancel_notes || '',
        status: 'active',
      })
      .select()
      .single();

    if (trialErr) {
      return NextResponse.json({ error: trialErr.message }, { status: 500 });
    }

    // 3. Schedule 7d / 3d / 1d reminders
    const reminders = [7, 3, 1].map((daysBefore) => ({
      trial_id: trial.id,
      days_before: daysBefore,
      remind_on: subtractDays(extracted.expiry_date, daysBefore),
      status: 'pending',
    }));

    await supabaseAdmin.from('reminders').insert(reminders);

    return NextResponse.json({ ok: true, trial }, { status: 201 });
  } catch (err: unknown) {
    console.error('Email webhook error:', err);
    const msg = err instanceof Error ? err.message : 'Webhook failed.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
