import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { supabaseAdmin } from '@/lib/supabase';

const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

type ExtractedTrial = {
  is_subscription_or_invoice: boolean;
  title: string;
  category: 'ai_dev' | 'streaming' | 'shopping' | 'apps';
  amount: number;
  billing_cycle: 'monthly' | 'yearly' | 'weekly';
  payment_method: string | null;
  start_date: string;
  expiry_date: string;
  expiry_time: string;
  cancel_notes: string | null;
};

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getTodayIST(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function normalizeDate(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim())) {
    return val.trim();
  }
  return fallback;
}

function normalizeTime(val: unknown): string {
  if (typeof val === 'string' && /^\d{1,2}:\d{2}/.test(val.trim())) {
    const [h, m] = val.trim().split(':');
    return `${h.padStart(2, '0')}:${m.slice(0, 2)}`;
  }
  return '23:59';
}

export async function POST(request: Request) {
  try {
    const url = new URL(request.url);
    const secret =
      url.searchParams.get('secret') || request.headers.get('x-webhook-secret');

    if (!process.env.WEBHOOK_SECRET || secret !== process.env.WEBHOOK_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const defaultUserId = (process.env.DEFAULT_USER_ID || '').trim() || null;
    const payload = await request.json();
    const subject = String(payload.subject || '').trim();
    const bodyText = String(payload.body || '').trim();
    const attachment = payload.attachment as
      | { filename?: string; mimeType?: string; base64?: string }
      | undefined;

    const combinedText = `Subject: ${subject}\n\n${bodyText}`.trim();
    const hasAttachment = Boolean(
      attachment?.base64 &&
        attachment?.mimeType &&
        ALLOWED_MIME.has(attachment.mimeType.toLowerCase())
    );

    if (!combinedText && !hasAttachment) {
      return NextResponse.json(
        { error: 'Empty email and no supported attachment' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Missing GEMINI_API_KEY' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const today = getTodayIST();

    const prompt = `Analyze this email and attached PDF/image (if provided).
First decide if it is a REAL free trial, active subscription, auto-renewal notice, membership, or renewal invoice for a specific user account.
Promotional sales emails ("40% off", "Black Friday", "Cyber Monday"), newsletters, blog digests, terms-of-service updates, and generic marketing MUST return "is_subscription_or_invoice": false.

Return ONLY valid JSON with these exact keys (no markdown fences, no commentary):
{
  "is_subscription_or_invoice": true or false,
  "title": "Brand or service name",
  "category": "ai_dev" | "streaming" | "shopping" | "apps",
  "amount": number (numeric amount in INR without currency symbol, 0 if missing),
  "billing_cycle": "monthly" | "yearly" | "weekly",
  "payment_method": string or null,
  "start_date": "YYYY-MM-DD",
  "expiry_date": "YYYY-MM-DD" (exact end/expiry/renewal date from text or PDF; never shift the year),
  "expiry_time": "HH:MM" (24-hour format; default "23:59" if not stated),
  "cancel_notes": "Short cancellation/renewal instructions including invoice number if present"
}

Today's date (IST): ${today}
Email content:
${combinedText}`;

    const parts: Array<
      | { text: string }
      | { inlineData: { data: string; mimeType: string } }
    > = [{ text: prompt }];

    if (hasAttachment && attachment?.base64 && attachment?.mimeType) {
      parts.push({
        inlineData: {
          data: attachment.base64,
          mimeType: attachment.mimeType.toLowerCase(),
        },
      });
    }

    const result = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [{ role: 'user', parts }],
      config: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    });

    const rawText = (result.text || '').trim();
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(cleaned) as Partial<ExtractedTrial>;

    if (parsed.is_subscription_or_invoice === false) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: 'Promotional/newsletter email' },
        { status: 200 }
      );
    }

    const title = (parsed.title || subject || 'Untitled Trial').trim();
    const startDate = normalizeDate(parsed.start_date, today);
    const expiryDate = normalizeDate(parsed.expiry_date, addDays(startDate, 30));
    const expiryTime = normalizeTime(parsed.expiry_time);

    // Duplicate check
    let dupQuery = supabaseAdmin
      .from('trials')
      .select('id')
      .ilike('title', title)
      .eq('expiry_date', expiryDate)
      .limit(1);

    if (defaultUserId) {
      dupQuery = dupQuery.eq('user_id', defaultUserId);
    }

    const { data: existing } = await dupQuery;
    if (existing && existing.length > 0) {
      return NextResponse.json(
        { ok: true, skipped: true, reason: 'Duplicate trial', existing_id: existing[0].id },
        { status: 200 }
      );
    }

    const category: ExtractedTrial['category'] =
      parsed.category &&
      ['ai_dev', 'streaming', 'shopping', 'apps'].includes(parsed.category)
        ? parsed.category
        : 'apps';

    const billingCycle: ExtractedTrial['billing_cycle'] =
      parsed.billing_cycle &&
      ['monthly', 'yearly', 'weekly'].includes(parsed.billing_cycle)
        ? parsed.billing_cycle
        : 'monthly';

    const amount = Number(parsed.amount);

    const { data: inserted, error: insertError } = await supabaseAdmin
      .from('trials')
      .insert({
        user_id: defaultUserId,
        title,
        category,
        amount: Number.isFinite(amount) ? amount : 0,
        billing_cycle: billingCycle,
        payment_method: parsed.payment_method || null,
        start_date: startDate,
        expiry_date: expiryDate,
        expiry_time: expiryTime,
        source: hasAttachment ? 'Gmail PDF Sync' : 'Gmail Auto-Sync',
        cancel_notes: parsed.cancel_notes || null,
        status: 'active',
      })
      .select()
      .single();

    if (insertError) {
      return NextResponse.json(
        { error: 'Database insert failed', details: insertError.message },
        { status: 500 }
      );
    }

    const reminders = [7, 3, 1].map((daysBefore) => ({
      trial_id: inserted.id,
      days_before: daysBefore,
      remind_on: addDays(expiryDate, -daysBefore),
      status: 'pending',
    }));

    await supabaseAdmin.from('reminders').insert(reminders);

    return NextResponse.json(
      { ok: true, used_attachment: hasAttachment, trial: inserted },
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
