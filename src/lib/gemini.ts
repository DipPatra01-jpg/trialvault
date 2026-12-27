import { GoogleGenAI, Type } from '@google/genai';
import { z } from 'zod';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });

export type TrialCategory = 'ai_dev' | 'streaming' | 'shopping' | 'apps';
const VALID_CATEGORIES: TrialCategory[] = ['ai_dev', 'streaming', 'shopping', 'apps'];

export const ExtractedTrialSchema = z.object({
  title: z.string(),
  category: z.enum(['ai_dev', 'streaming', 'shopping', 'apps']),
  amount: z.number().nonnegative(),
  billing_cycle: z.enum(['monthly', 'yearly', 'weekly']),
  payment_method: z.string(),
  start_date: z.string(),   // YYYY-MM-DD
  expiry_date: z.string(),  // YYYY-MM-DD
  expiry_time: z.string(),  // HH:MM 24-hour (e.g. "17:43"), default "23:59"
  cancel_notes: z.string(),
});

export type ExtractedTrial = z.infer<typeof ExtractedTrialSchema>;

const CATEGORY_RULES: Array<{ category: TrialCategory; pattern: RegExp }> = [
  {
    category: 'ai_dev',
    pattern:
      /\b(chatgpt|openai|claude|anthropic|gemini|google ai|perplexity|cursor|copilot|github|vercel|supabase|aws|azure|gcp|netlify|render|railway|figma|adobe|creative cloud|photoshop|illustrator|canva|notion|linear|slack|loom|jetbrains|replit|midjourney|runway|elevenlabs|grammarly|coursera|udemy|leetcode|datacamp|postman)\b/i,
  },
  {
    category: 'streaming',
    pattern:
      /\b(netflix|spotify|youtube|prime video|hotstar|jiohotstar|jiocinema|disney|apple tv|apple music|sony liv|sonyliv|zee5|mx player|hulu|max|hbo|crunchyroll|audible|kindle|kuku\s?tv|pocket fm|kuku fm|gaana|jiosaavn|wynk|twitch|discord nitro|patreon)\b/i,
  },
  {
    category: 'shopping',
    pattern:
      /\b(amazon prime|prime membership|flipkart|flipkart plus|flipkart vip|swiggy|swiggy one|zomato|zomato gold|blinkit|zepto|instamart|bigbasket|bbnow|myntra|ajio|nykaa|meesho|lenskart|uber one|ola|rapido|makemytrip|mmt|bookmyshow|cred|paytm first)\b/i,
  },
  {
    category: 'apps',
    pattern:
      /\b(cult\.?fit|cultfit|healthify|myfitnesspal|strava|nike run|headspace|calm|duolingo|icloud|google one|google storage|dropbox|onedrive|vpn|nordvpn|expressvpn|proton|1password|bitwarden|tinder|bumble|hinge|truecaller|inshot|capcut|lightroom|goodnotes|todoist|obsidian)\b/i,
  },
];

const MONTHS: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function parseDateToken(raw: string): string | null {
  const s = raw.trim();

  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;

  m = s.match(/(\d{1,2})\s+([A-Za-z]+),?\s+(\d{4})/);
  if (m && MONTHS[m[2].toLowerCase()]) {
    return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, '0')}`;
  }

  m = s.match(/([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (m && MONTHS[m[1].toLowerCase()]) {
    return `${m[3]}-${MONTHS[m[1].toLowerCase()]}-${m[2].padStart(2, '0')}`;
  }

  m = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;

  return null;
}

function findLabeledDate(text: string, labelPattern: RegExp): string | null {
  const match = text.match(labelPattern);
  if (!match || !match[1]) return null;
  return parseDateToken(match[1]);
}

function parseExplicitTime(text: string): string | null {
  const m = text.match(
    /(?:end\s+date|scheduled\s+debit\s+time|debit\s+time)[^\n\r]*?(\d{1,2}):(\d{2})\s*(AM|PM)?/i
  );
  if (!m) return null;
  let hour = Number(m[1]);
  const min = m[2];
  const ampm = (m[3] || '').toUpperCase();
  if (ampm === 'PM' && hour < 12) hour += 12;
  if (ampm === 'AM' && hour === 12) hour = 0;
  if (hour > 23 || Number(min) > 59) return null;
  return `${String(hour).padStart(2, '0')}:${min}`;
}

function matchKnownCategory(title: string, rawText: string): TrialCategory | null {
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(title)) return rule.category;
  }
  const combined = `${title} ${rawText}`;
  for (const rule of CATEGORY_RULES) {
    if (rule.pattern.test(combined)) return rule.category;
  }
  return null;
}

async function classifyWithWebSearch(
  title: string,
  fallback: TrialCategory
): Promise<TrialCategory> {
  try {
    const res = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: `Search the web to find out what "${title}" is, then classify this subscription into EXACTLY ONE of these 4 keys:
- ai_dev (AI tools, developer/coding tools, cloud hosting, design/productivity SaaS, learning platforms)
- streaming (Video, movies, shows, music, podcasts, audiobooks, anime, OTT platforms)
- shopping (E-commerce memberships, food/grocery delivery passes, ride passes, retail loyalty)
- apps (Fitness/health, cloud storage, VPN/security, dating, utilities, mobile apps)

Reply with ONLY the single category key (ai_dev, streaming, shopping, or apps) and nothing else.`,
      config: {
        temperature: 0,
        tools: [{ googleSearch: {} }],
      },
    });

    const raw = (res.text || '').trim().toLowerCase();
    const matched = VALID_CATEGORIES.find((cat) => raw.includes(cat));
    return matched || fallback;
  } catch (err) {
    console.warn('Web category lookup skipped:', err);
    return fallback;
  }
}

export async function extractTrialDetails(input: {
  text?: string;
  imageBase64?: string;
  mimeType?: string;
}): Promise<ExtractedTrial> {
  const today = new Date().toISOString().slice(0, 10);

  const prompt = `Extract free-trial or auto-renewal subscription details from the provided email text or screenshot.
Today's date is ${today}.

CRITICAL DATE & TIME RULES (DO NOT GUESS OR ADD A YEAR/MONTH):
- If the text explicitly contains "Subscription End Date", "End Date", "Expiry Date", "Trial Ends", "Scheduled Debit Date", "Next Billing Date", or "Renewal Date", COPY THAT EXACT YEAR, MONTH, AND DAY into expiry_date (in YYYY-MM-DD format).
- Copy "Subscription Start Date" / "Start Date" exactly into start_date (in YYYY-MM-DD).
- ONLY calculate expiry_date from today or start_date if NO end/debit/renewal date is stated in the text.
- If a time is given for the end/debit deadline (e.g. "5:43 PM IST"), convert it to 24-hour HH:MM in expiry_time (e.g. "17:43"). If no time is mentioned, use "23:59".

STRICT CATEGORY RULES (pick exactly one):
- "ai_dev": AI tools, dev tools, cloud hosting, design/productivity SaaS, learning platforms.
- "streaming": Video, movies, music, podcasts, audiobooks, anime, OTT platforms.
- "shopping": E-commerce memberships, food/grocery/ride passes, retail loyalty.
- "apps": Fitness/health, cloud storage, VPN/security, dating, utilities, mobile apps.

Other rules:
- Return numeric amount in INR (number only, no ₹ symbol or commas). If shown in USD ($), convert using 1 USD = 85 INR and mention original USD in cancel_notes.
- Normalize billing_cycle to "weekly", "monthly", or "yearly".
- Write 1 crisp actionable sentence in cancel_notes (mention debit time if given).`;

  const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [
    { text: prompt },
  ];

  if (input.text) {
    parts.push({ text: `Email / Receipt Text:\n${input.text}` });
  }
  if (input.imageBase64 && input.mimeType) {
    parts.push({
      inlineData: { data: input.imageBase64, mimeType: input.mimeType },
    });
  }

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-flash-lite',
    contents: [{ role: 'user', parts }],
    config: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          category: { type: Type.STRING, enum: ['ai_dev', 'streaming', 'shopping', 'apps'] },
          amount: { type: Type.NUMBER },
          billing_cycle: { type: Type.STRING, enum: ['monthly', 'yearly', 'weekly'] },
          payment_method: { type: Type.STRING },
          start_date: { type: Type.STRING },
          expiry_date: { type: Type.STRING },
          expiry_time: { type: Type.STRING },
          cancel_notes: { type: Type.STRING },
        },
        required: [
          'title',
          'category',
          'amount',
          'billing_cycle',
          'payment_method',
          'start_date',
          'expiry_date',
          'expiry_time',
          'cancel_notes',
        ],
      },
    },
  });

  const parsed = ExtractedTrialSchema.parse(JSON.parse(response.text || '{}'));
  const rawText = input.text || '';

  // 1. Enforce explicit dates & time directly from email text
  if (rawText) {
    const explicitStart = findLabeledDate(
      rawText,
      /(?:subscription\s+)?start\s+date\s*[:\-]\s*([^\n\r]+)/i
    );
    const explicitEnd =
      findLabeledDate(
        rawText,
        /(?:subscription\s+)?(?:end|expiry|expiration|renewal|next\s+billing)\s+date\s*[:\-]\s*([^\n\r]+)/i
      ) ||
      findLabeledDate(
        rawText,
        /(?:scheduled\s+)?(?:debit|billing|charge|auto[- ]?pay)\s+date\s*[:\-]\s*([^\n\r]+)/i
      );
    const explicitTime = parseExplicitTime(rawText);

    if (explicitStart) parsed.start_date = explicitStart;
    if (explicitEnd) parsed.expiry_date = explicitEnd;
    if (explicitTime) parsed.expiry_time = explicitTime;
  }

  if (!/^\d{2}:\d{2}$/.test(parsed.expiry_time || '')) {
    parsed.expiry_time = '23:59';
  }

  // 2. Known brand fast path -> otherwise look up the brand on Google Search
  const knownCategory = matchKnownCategory(parsed.title, rawText);
  if (knownCategory) {
    parsed.category = knownCategory;
  } else {
    parsed.category = await classifyWithWebSearch(parsed.title, parsed.category);
  }

  return parsed;
}
