import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

function subtractDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

// GET /api/trials — fetch all trials + their reminders
export async function GET() {
  const { data, error } = await supabaseAdmin
    .from('trials')
    .select('*, reminders(*)')
    .order('expiry_date', { ascending: true });

  if (error) {
    console.error('Fetch trials error:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data });
}

// POST /api/trials — save a trial & auto-create 7d / 3d / 1d reminders
export async function POST(req: Request) {
  try {
    const body = await req.json();

    const { data: trial, error: trialErr } = await supabaseAdmin
      .from('trials')
      .insert({
        title: body.title,
        category: body.category || 'ai_dev',
        amount: Number(body.amount || 0),
        billing_cycle: body.billing_cycle || 'monthly',
        payment_method: body.payment_method || '',
        start_date: body.start_date,
        expiry_date: body.expiry_date,
        expiry_time: body.expiry_time || '23:59',
        source: body.source || 'Manual',
        cancel_notes: body.cancel_notes || '',
        status: 'active',
      })
      .select()
      .single();

    if (trialErr) {
      console.error('Insert trial error:', trialErr);
      return NextResponse.json({ error: trialErr.message }, { status: 500 });
    }

    const remindersToInsert = [7, 3, 1].map((daysBefore) => ({
      trial_id: trial.id,
      days_before: daysBefore,
      remind_on: subtractDays(body.expiry_date, daysBefore),
      status: 'pending',
    }));

    const { error: remErr } = await supabaseAdmin
      .from('reminders')
      .insert(remindersToInsert);

    if (remErr) {
      console.error('Insert reminders error:', remErr);
    }

    return NextResponse.json({ data: trial }, { status: 201 });
  } catch (err: unknown) {
    console.error('Save trial error:', err);
    const msg = err instanceof Error ? err.message : 'Failed to save trial.';
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
