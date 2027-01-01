const APP_URL = 'https://trialvault-omega.vercel.app';

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== 'SAVE_EMAIL') return false;

  (async () => {
    try {
      const stored = await chrome.storage.local.get(['tv_session']);
      const session = stored.tv_session;
      if (!session?.access_token) {
        sendResponse({ ok: false, error: 'Please click the TrialVault extension icon and sign in first.' });
        return;
      }

      const extractRes = await fetch(`${APP_URL}/api/trials/extract`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        credentials: 'include',
        body: JSON.stringify({ text: message.text }),
      });
      const extractData = await extractRes.json();
      if (!extractRes.ok) throw new Error(extractData.error || 'AI extraction failed');

      const extracted = extractData.data || extractData.trial || extractData;

      const saveRes = await fetch(`${APP_URL}/api/trials`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
        credentials: 'include',
        body: JSON.stringify({
          title: extracted.title || message.subject || 'Untitled Trial',
          category: extracted.category || 'Subscription',
          amount: Number(extracted.amount || 0),
          billing_cycle: extracted.billing_cycle || 'monthly',
          payment_method: extracted.payment_method || null,
          start_date: extracted.start_date || new Date().toISOString().slice(0, 10),
          expiry_date: extracted.expiry_date || null,
          expiry_time: extracted.expiry_time || '23:59',
          cancel_notes: extracted.cancel_notes || null,
          source: 'gmail_extension',
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveData.error || 'Failed to save trial');

      sendResponse({ ok: true, title: extracted.title || message.subject || 'Trial' });
    } catch (err) {
      sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Something went wrong' });
    }
  })();

  return true;
});
