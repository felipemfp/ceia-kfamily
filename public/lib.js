export const PARTS = [
  ['entrada', 'Entrada'], ['primeiro', 'Prato principal'], ['segundo', 'Acompanhamentos'],
  ['sobremesa', 'Sobremesa'], ['bebidas', 'Bebidas'],
];

// Cria elementos. Texto sempre entra como texto, nunca como HTML.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && !['list', 'form'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

// --- memória do aparelho ---
// Sempre relê antes de gravar: outra aba pode ter salvo algo, como o link de organizador.
const KEY = 'ceia';
export const newToken = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
let fallback = {}; // quando o navegador bloqueia o armazenamento
export function device() {
  let d = fallback;
  try { d = JSON.parse(localStorage.getItem(KEY)) ?? fallback; } catch { /* bloqueado ou corrompido */ }
  for (const k of ['polls', 'bought', 'ballots', 'recipes']) d[k] ??= {};
  return d;
}
export function update(change) {
  const d = device();
  change(d);
  fallback = d;
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* vale só nesta visita */ }
}
export const remember = (code, data) => update((d) => { d.polls[code] = { ...d.polls[code], ...data }; });

export async function api(method, path, { code, body, raw, voter, admin = device().polls[code]?.admin } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { ...(voter && { 'x-voter': voter }), ...(admin && { 'x-admin': admin }) },
      body: raw ?? (body && JSON.stringify(body)),
    });
  } catch {
    throw new Error('Sem conexão. Confira a internet e tente de novo.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? 'Algo deu errado. Tente de novo.'), { status: res.status });
  return data;
}

export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('on'), 4000);
}

// Trava o botão enquanto salva e mostra o erro perto dele.
export async function busy(button, errorEl, work) {
  button.disabled = true;
  if (errorEl) errorEl.textContent = '';
  try { return await work(); } catch (e) {
    if (errorEl) { errorEl.textContent = e.message; errorEl.scrollIntoView({ block: 'center' }); } else toast(e.message);
  } finally { button.disabled = false; }
}

export async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('Não consegui abrir essa foto. Tente outra, em JPG ou PNG.'); });
    for (const size of [640, 400, 240]) {
      const k = Math.min(1, size / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = h('canvas', { width: Math.max(1, Math.round(img.naturalWidth * k)), height: Math.max(1, Math.round(img.naturalHeight * k)) });
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
      if (blob && blob.size < 390_000) return blob;
    }
    throw new Error('Essa foto é grande demais. Tente outra.');
  } finally { URL.revokeObjectURL(url); }
}

export const day = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
export const moment = (iso) => new Date(iso).toLocaleString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
export const people = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
const two = (n) => String(n).padStart(2, '0');
export const localDate = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const localMinute = (d) => `${localDate(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
