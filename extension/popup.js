const SUPABASE_URL = 'https://piwkekgzkelnvcltehwo.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_Q5304a42x4BFP0qEJOY_0w_Egb3Ji5c';
const APP_URL = 'https://trialvault-omega.vercel.app';

const loginView = document.getElementById('login-view');
const signedInView = document.getElementById('signed-in-view');
const userLabel = document.getElementById('user-label');
const statusEl = document.getElementById('status');

function showStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = `msg ${isError ? 'err' : 'ok'}`;
}

function render(session) {
  if (session?.access_token) {
    loginView.classList.add('hidden');
    signedInView.classList.remove('hidden');
    userLabel.textContent = `Connected as ${session.user?.email || 'your account'}. Open any email in Gmail and click "Save to TrialVault".`;
  } else {
    loginView.classList.remove('hidden');
    signedInView.classList.add('hidden');
  }
}

chrome.storage.local.get(['tv_session'], (res) => render(res.tv_session));

document.getElementById('login-btn').addEventListener('click', async () => {
  const email = document.getElementById('email').value.trim();
  const password = document.getElementById('password').value;
  if (!email || !password) return showStatus('Enter both email and password.', true);

  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error_description || data.msg || 'Sign in failed');
    await chrome.storage.local.set({ tv_session: data });
    render(data);
    showStatus('Connected! Open any email in Gmail to save it.');
  } catch (err) {
    showStatus(err.message || 'Sign in failed', true);
  }
});

document.getElementById('logout-btn').addEventListener('click', async () => {
  await chrome.storage.local.remove(['tv_session']);
  render(null);
  statusEl.className = 'msg hidden';
});

document.getElementById('open-btn').addEventListener('click', () => {
  chrome.tabs.create({ url: APP_URL });
});
