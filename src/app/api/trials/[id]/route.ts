import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';

// PATCH /api/trials/:id — update status or edit trial details
export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = await req.json();

  const allowedFields: Record<string, unknown> = {};
  const keys = [
    'title',
    'category',
    'amount',
    'billing_cycle',
    'payment_method',
    'start_date',
    'expiry_date',
    'expiry_time',
    'cancel_notes',
    'status',
  ];

  for (const key of keys) {
    if (body[key] !== undefined) {
      allowedFields[key] = key === 'amount' ? Number(body[key] || 0) : body[key];
    }
  }

  const { data, error } = await supabaseAdmin
    .from('trials')
    .update(allowedFields)
    .eq('id', id)
    .select('*, reminders(*)')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ data });
}

// DELETE /api/trials/:id — remove a trial
export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  const { error } = await supabaseAdmin.from('trials').delete().eq('id', id);
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ deleted: true });
}
