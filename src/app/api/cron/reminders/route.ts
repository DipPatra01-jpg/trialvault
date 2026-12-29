import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { supabaseAdmin } from '@/lib/supabase';

function getTodayIST(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization');
  if (
    process.env.CRON_SECRET &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: 'Missing RESEND_API_KEY' }, { status: 500 });
  }

  const resend = new Resend(apiKey);
  const fromEmail = process.env.RESEND_FROM_EMAIL || 'TrialVault <onboarding@resend.dev>';
  const today = getTodayIST();

  // Fetch all pending reminders due today or earlier for active trials
  const { data: reminders, error } = await supabaseAdmin
    .from('reminders')
    .select('id, days_before, remind_on, trial:trials(id, user_id, title, amount, billing_cycle, expiry_date, expiry_time, payment_method, cancel_notes, status)')
    .eq('status', 'pending')
    .lte('remind_on', today);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let sentCount = 0;
  const skipped: string[] = [];

  for (const r of reminders ?? []) {
    const trial = Array.isArray(r.trial) ? r.trial[0] : r.trial;
    if (!trial || trial.status !== 'active') {
      await supabaseAdmin.from('reminders').update({ status: 'skipped' }).eq('id', r.id);
      skipped.push(r.id);
      continue;
    }

    // Look up recipient email from Supabase Auth if trial has a user_id
    let toEmail = process.env.ALERT_EMAIL || '';
    if (trial.user_id) {
      const { data: userData } = await supabaseAdmin.auth.admin.getUserById(trial.user_id);
      if (userData?.user?.email) {
        toEmail = userData.user.email;
      }
    }

    if (!toEmail) {
      skipped.push(r.id);
      continue;
    }

    const { error: mailError } = await resend.emails.send({
      from: fromEmail,
      to: toEmail,
      subject: `⏰ ${trial.title} renews in ${r.days_before}d — ₹${trial.amount}`,
      html: `
        <div style="font-family:sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#111827;">TrialVault Reminder</h2>
          <p style="color:#374151;font-size:14px;">
            Your <strong>${trial.title}</strong> plan ends on
            <strong>${trial.expiry_date} at ${trial.expiry_time || '23:59'} IST</strong>.
          </p>
          <p style="color:#b91c1c;font-size:15px;font-weight:bold;">
            Upcoming debit: ₹${trial.amount} (${trial.billing_cycle})
            ${trial.payment_method ? ` via ${trial.payment_method}` : ''}
          </p>
          <p style="color:#374151;font-size:13px;">
            <strong>How to cancel:</strong> ${trial.cancel_notes || 'Open the service billing settings before expiry.'}
          </p>
          <a href="https://trialvault-omega.vercel.app" style="display:inline-block;margin-top:12px;padding:10px 18px;background:#4f46e5;color:#fff;text-decoration:none;border-radius:8px;font-size:13px;font-weight:bold;">
            Open TrialVault
          </a>
        </div>
      `,
    });

    if (!mailError) {
      await supabaseAdmin
        .from('reminders')
        .update({ status: 'sent', sent_at: new Date().toISOString() })
        .eq('id', r.id);
      sentCount += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    checked: reminders?.length ?? 0,
    sent: sentCount,
    skipped: skipped.length,
  });
}
