const BUTTON_ID = 'trialvault-save-btn';

function showToast(text, isError = false) {
  const existing = document.getElementById('trialvault-toast');
  if (existing) existing.remove();

  const toast = document.createElement('div');
  toast.id = 'trialvault-toast';
  toast.textContent = text;
  Object.assign(toast.style, {
    position: 'fixed', bottom: '24px', right: '24px', zIndex: '999999',
    padding: '12px 16px', borderRadius: '10px', fontSize: '13px', fontWeight: '600',
    fontFamily: 'system-ui, sans-serif', color: '#fff',
    background: isError ? '#dc2626' : '#059669',
    boxShadow: '0 10px 25px rgba(0,0,0,0.35)',
  });
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 4000);
}

function injectButton() {
  if (document.getElementById(BUTTON_ID)) return;
  const subjectEl = document.querySelector('h2.hP');
  if (!subjectEl) return;

  const btn = document.createElement('button');
  btn.id = BUTTON_ID;
  btn.type = 'button';
  btn.textContent = '🛡️ Save to TrialVault';
  Object.assign(btn.style, {
    marginLeft: '12px', padding: '6px 12px', borderRadius: '8px',
    border: '1px solid #6366f1', background: '#4f46e5', color: '#ffffff',
    fontSize: '12px', fontWeight: '600', cursor: 'pointer', verticalAlign: 'middle',
  });

  btn.addEventListener('click', () => {
    const subject = document.querySelector('h2.hP')?.innerText || '';
    const bodies = Array.from(document.querySelectorAll('.a3s.aiL'));
    const bodyText = bodies.length ? bodies[bodies.length - 1].innerText : '';
    if (!subject && !bodyText) return showToast('Could not read this email text.', true);

    btn.disabled = true;
    btn.textContent = 'Saving…';

    chrome.runtime.sendMessage(
      { type: 'SAVE_EMAIL', subject, text: `Subject: ${subject}\n\n${bodyText}`.slice(0, 12000) },
      (response) => {
        btn.disabled = false;
        btn.textContent = '🛡️ Save to TrialVault';
        if (chrome.runtime.lastError || !response?.ok) {
          return showToast(response?.error || chrome.runtime.lastError?.message || 'Save failed', true);
        }
        showToast(`Saved "${response.title}" to TrialVault!`);
      }
    );
  });

  subjectEl.parentElement.appendChild(btn);
}

const observer = new MutationObserver(() => injectButton());
observer.observe(document.body, { childList: true, subtree: true });
injectButton();
