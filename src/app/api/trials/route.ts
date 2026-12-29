import { NextResponse } from 'next/server';
import { createSupabaseServer } from '@/lib/supabase-server';

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function GET() {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('trials')
    .select('*, reminders(*)')
    .eq('user_id', user.id)
    .order('expiry_date', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ data: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json();
  const expiryDate = String(body.expiry_date || '').trim();
  const startDate = String(body.start_date || expiryDate).trim();

  const { data: inserted, error } = await supabase
    .from('trials')
    .insert({
      user_id: user.id,
      title: String(body.title || 'Untitled Trial').trim(),
      category: body.category || 'apps',
      amount: Number(body.amount) || 0,
      billing_cycle: body.billing_cycle || 'monthly',
      payment_method: body.payment_method || null,
      start_date: startDate,
      expiry_date: expiryDate,
      expiry_time: body.expiry_time || '23:59',
      source: body.source || 'Manual',
      cancel_notes: body.cancel_notes || body.cancel_instructions || null,
      status: 'active',
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const reminders = [7, 3, 1].map((daysBefore) => ({
    trial_id: inserted.id,
    days_before: daysBefore,
    remind_on: addDays(expiryDate, -daysBefore),
    status: 'pending',
  }));

  await supabase.from('reminders').insert(reminders);

  return NextResponse.json({ data: inserted }, { status: 201 });
}
