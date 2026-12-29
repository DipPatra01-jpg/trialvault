import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { supabaseAdmin } from '@/lib/supabase';

const MAX_ATTACHMENT_BYTES = 4 * 1024 * 1024; // 4 MB
const SUPPORTED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

async function resolveUserId(userEmail?: string | null): Promise<string | null> {
  const email = userEmail?.trim().toLowerCase();

  if (email) {
    let page = 1;
    const perPage = 200;

    while (true) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({
        page,
        perPage,
      });

      if (error) {
        console.error('Supabase listUsers error:', error);
        return null;
      }

      const match = data.users.find(
        (u) => u.email?.trim().toLowerCase() === email
      );
      if (match) return match.id;

      if (data.users.length < perPage) break;
      page += 1;
    }

    return null;
  }

  return process.env.DEFAULT_USER_ID?.trim() || null;
}

function buildReminders(trialId: string, expiryDate: string) {
  const base = new Date(`${expiryDate}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return [];

  return [7, 3, 1].map((daysBefore) => {
    const remind = new Date(base);
    remind.setUTCDate(remind.getUTCDate() - daysBefore);
    return {
      trial_id: trialId,
      days_before: daysBefore,
      remind_on: remind.toISOString().slice(0, 10),
      status: 'pending',
    };
  });
}

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.WEBHOOK_SECRET?.trim();
    const providedSecret =
      req.nextUrl.searchParams.get('secret')?.trim() ||
      req.headers.get('x-webhook-secret')?.trim();

    if (!expectedSecret || providedSecret !== expectedSecret) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const subject = String(body.subject || '').trim();
    const textBody = String(body.body || body.text || '').trim();
    const from = String(body.from || '').trim();
    const userEmail = body.user_email ? String(body.user_email).trim() : null;
    const attachment = body.attachment as
      | { mimeType?: string; data?: string; filename?: string }
      | undefined;

    if (!subject && !textBody && !attachment?.data) {
      return NextResponse.json(
        { error: 'Empty email payload' },
        { status: 400 }
      );
    }

    const targetUserId = await resolveUserId(userEmail);
    if (!targetUserId) {
      return NextResponse.json(
        {
          error: userEmail
            ? `No TrialVault account found for ${userEmail}`
            : 'DEFAULT_USER_ID is not configured',
        },
        { status: 404 }
      );
    }

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

    const prompt = `Analyze this email (and optional invoice attachment) and determine if it is a real free trial, membership, subscription, billing confirmation, or invoice/receipt.
Mark promotional newsletters, marketing blasts, deals, or general updates with "is_subscription_or_invoice": false.

Return ONLY valid JSON with these exact keys:
{
  "is_subscription_or_invoice": boolean,
  "title": string,
  "category": string,
  "amount": number | null,
  "billing_cycle": string,
  "payment_method": string,
  "start_date": "YYYY-MM-DD" | null,
  "expiry_date": "YYYY-MM-DD" | null,
  "expiry_time": "HH:MM" (24-hour format, default "23:59"),
  "cancel_notes": string
}

Email From: ${from}
Email Subject: ${subject}
Email Body:
${textBody}`;

    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: prompt }];

    if (attachment?.data && attachment?.mimeType) {
      const mimeType = attachment.mimeType.toLowerCase();
      const approxBytes = Math.ceil((attachment.data.length * 3) / 4);
      if (SUPPORTED_MIME_TYPES.has(mimeType) && approxBytes <= MAX_ATTACHMENT_BYTES) {
        parts.push({
          inlineData: {
            mimeType,
            data: attachment.data,
          },
        });
      }
    }

    const aiRes = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
      },
    });

    const rawText = aiRes.text?.trim() || '{}';
    const extracted = JSON.parse(rawText);

    if (!extracted.is_subscription_or_invoice) {
      return NextResponse.json({
        ok: true,
        skipped: true,
        reason: 'Promotional/newsletter email',
      });
    }

    const title = String(extracted.title || subject || 'Untitled Trial').trim();
    const expiryDate =
      typeof extracted.expiry_date === 'string' && extracted.expiry_date.trim()
        ? extracted.expiry_date.trim()
        : null;

    if (expiryDate) {
      const { data: existing } = await supabaseAdmin
        .from('trials')
        .select('id')
        .eq('user_id', targetUserId)
        .ilike('title', title)
        .eq('expiry_date', expiryDate)
        .maybeSingle();

      if (existing) {
        return NextResponse.json({
          ok: true,
          skipped: true,
          reason: 'Duplicate trial',
          existing_id: existing.id,
        });
      }
    }

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('trials')
      .insert({
        user_id: targetUserId,
        title,
        category: extracted.category || 'Subscription',
        amount:
          typeof extracted.amount === 'number' ? extracted.amount : null,
        billing_cycle: extracted.billing_cycle || 'monthly',
        payment_method: extracted.payment_method || null,
        start_date: extracted.start_date || new Date().toISOString().slice(0, 10),
        expiry_date: expiryDate,
        expiry_time: extracted.expiry_time || '23:59',
        source: 'email_webhook',
        cancel_notes: extracted.cancel_notes || null,
        status: 'active',
      })
      .select()
      .single();

    if (insertError) {
      console.error('Insert trial error:', insertError);
      return NextResponse.json(
        { error: insertError.message },
        { status: 500 }
      );
    }

    if (expiryDate) {
      const reminderRows = buildReminders(inserted.id, expiryDate);
      if (reminderRows.length > 0) {
        await supabaseAdmin.from('reminders').insert(reminderRows);
      }
    }

    return NextResponse.json(
      { ok: true, user_id: targetUserId, trial: inserted },
      { status: 201 }
    );
  } catch (err) {
    console.error('Webhook error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
