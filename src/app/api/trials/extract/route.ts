import { NextResponse } from 'next/server';
import { extractTrialDetails } from '@/lib/gemini';

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const text = (formData.get('text') as string) || '';

      if (!file && !text) {
        return NextResponse.json({ error: 'Provide an image/PDF or text.' }, { status: 400 });
      }

      let imageBase64: string | undefined;
      let mimeType: string | undefined;

      if (file) {
        const buffer = Buffer.from(await file.arrayBuffer());
        imageBase64 = buffer.toString('base64');
        mimeType = file.type || 'image/png';
      }

      const data = await extractTrialDetails({ text, imageBase64, mimeType });
      return NextResponse.json({ data });
    }

    const body = await req.json();
    if (!body.text) {
      return NextResponse.json({ error: 'Missing email text.' }, { status: 400 });
    }

    const data = await extractTrialDetails({ text: body.text });
    return NextResponse.json({ data });
  } catch (err) {
    console.error('Extraction error:', err);
    return NextResponse.json({ error: 'Failed to extract trial details.' }, { status: 500 });
  }
}
