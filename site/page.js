// Light or dark. It follows the phone's setting until someone taps the button.
const root = document.documentElement;
const button = document.getElementById('theme');
const system = matchMedia('(prefers-color-scheme: dark)');
const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : system.matches);
const label = () => { button.textContent = dark() ? 'Light' : 'Dark'; button.setAttribute('aria-label', `${button.textContent} colours`); };
button.addEventListener('click', () => {
  root.dataset.theme = dark() ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
  label();
});
system.addEventListener('change', label);
label();

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const load = () => fetch('data/advisor.json').then((r) => r.json());
export const skillName = (s) => { if (s === 'the-tasting') return 'The Tasting'; const t = s.replace(/-/g, ' '); return t[0].toUpperCase() + t.slice(1); };

// One recorded reply, with what decided it beside the words.
export const turn = (r, extra = '', image = '') => `<article class="turn"><div><p class="label">${esc(r.product)}</p>
<p class="say shopper">${esc(r.shopper)}</p><p class="say advisor">${esc(r.advisor)}</p>${image}</div>
<div class="why">${r.code ? `<h3>What code decided</h3><p>${esc(r.code)}</p>` : ''}<h3>${r.skills.length > 1 ? 'Skills' : 'Skill'} used</h3><p>${r.skills.length ? r.skills.map(skillName).join(', ') : 'None needed'}</p>${extra}</div></article>`;
