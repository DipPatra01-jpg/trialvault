import { NextResponse } from 'next/server';
import { GoogleGenAI } from '@google/genai';
import { createSupabaseServer } from '@/lib/supabase-server';
import { supabaseAdmin } from '@/lib/supabase';

const DAILY_LIMIT = 15;
const ALLOWED_MIME = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function getTodayIST(): string {
  return new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr;
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export async function POST(request: Request) {
  try {
    // 1. Require logged-in user
    const supabase = await createSupabaseServer();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'Please sign in first.' }, { status: 401 });
    }

    // 2. Enforce daily AI extraction limit per user
    const today = getTodayIST();
    const { data: usage } = await supabaseAdmin
      .from('ai_usage')
      .select('count')
      .eq('user_id', user.id)
      .eq('usage_date', today)
      .maybeSingle();

    const currentCount = usage?.count ?? 0;
    if (currentCount >= DAILY_LIMIT) {
      return NextResponse.json(
        { error: `Daily AI limit reached (${DAILY_LIMIT}/day). Try again tomorrow or add manually.` },
        { status: 429 }
      );
    }

    // 3. Support both JSON { text } and multipart file upload
    const contentType = request.headers.get('content-type') || '';
    let emailText = '';
    let filePart: { inlineData: { data: string; mimeType: string } } | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      emailText = String(formData.get('text') || '').trim();
      const file = formData.get('file');
      if (file instanceof File && file.size > 0) {
        const mime = (file.type || '').toLowerCase();
        if (!ALLOWED_MIME.has(mime)) {
          return NextResponse.json(
            { error: 'Unsupported file type. Upload a PDF, PNG, JPG, or WEBP.' },
            { status: 400 }
          );
        }
        const buf = Buffer.from(await file.arrayBuffer());
        filePart = {
          inlineData: { data: buf.toString('base64'), mimeType: mime },
        };
      }
    } else {
      const body = await request.json();
      emailText = String(body.text || '').trim();
    }

    if (!emailText && !filePart) {
      return NextResponse.json(
        { error: 'Provide email text or upload a PDF/image.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'Missing GEMINI_API_KEY' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Extract the subscription, free trial, membership, or renewal invoice details from this text and attached PDF/image (if provided).
Return ONLY valid JSON with these exact keys (no markdown fences, no commentary):
{
  "title": "Brand or service name",
  "category": "ai_dev" | "streaming" | "shopping" | "apps",
  "amount": number (numeric amount in INR without symbol, 0 if missing),
  "billing_cycle": "monthly" | "yearly" | "weekly",
  "payment_method": string or null,
  "start_date": "YYYY-MM-DD",
  "expiry_date": "YYYY-MM-DD" (exact date; never shift the year),
  "expiry_time": "HH:MM" (24-hour format; default "23:59"),
  "cancel_notes": "Short cancellation/renewal instructions"
}

Today's date (IST): ${today}
Content:
${emailText}`;

    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [{ text: prompt }];
    if (filePart) parts.push(filePart);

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

    const parsed = JSON.parse(cleaned);
    const startDate =
      typeof parsed.start_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.start_date)
        ? parsed.start_date
        : today;
    const expiryDate =
      typeof parsed.expiry_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.expiry_date)
        ? parsed.expiry_date
        : addDays(startDate, 30);

    // 4. Increment daily usage counter
    await supabaseAdmin.from('ai_usage').upsert(
      { user_id: user.id, usage_date: today, count: currentCount + 1 },
      { onConflict: 'user_id,usage_date' }
    );

    return NextResponse.json({
      data: {
        title: parsed.title || '',
        category: ['ai_dev', 'streaming', 'shopping', 'apps'].includes(parsed.category)
          ? parsed.category
          : 'apps',
        amount: Number.isFinite(Number(parsed.amount)) ? Number(parsed.amount) : 0,
        billing_cycle: ['monthly', 'yearly', 'weekly'].includes(parsed.billing_cycle)
          ? parsed.billing_cycle
          : 'monthly',
        payment_method: parsed.payment_method || null,
        start_date: startDate,
        expiry_date: expiryDate,
        expiry_time:
          typeof parsed.expiry_time === 'string' && /^\d{1,2}:\d{2}/.test(parsed.expiry_time)
            ? parsed.expiry_time.slice(0, 5)
            : '23:59',
        cancel_notes: parsed.cancel_notes || null,
      },
      remaining_today: DAILY_LIMIT - (currentCount + 1),
    });
  } catch (err) {
    console.error('Extract error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Extraction failed' },
      { status: 500 }
    );
  }
}
