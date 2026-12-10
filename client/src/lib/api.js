export const inr = (n) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export const dt = (ms) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit'
  });

export function getToken() {
  try {
    return localStorage.getItem('bb_token');
  } catch {
    return null;
  }
}

export function setToken(t) {
  try {
    if (t) localStorage.setItem('bb_token', t);
    else localStorage.removeItem('bb_token');
  } catch {}
}

export async function rawFetch(path, method = 'GET', body, token = getToken()) {
  const res = await fetch(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error || 'Something went wrong.');
    err.status = res.status;
    err.code = json.code;
    throw err;
  }
  return json;
}

export const api = (method, path, body, token) =>
  rawFetch('/api/v1' + path, method, body, token);

export function pickFile(accept = 'image/*,application/pdf', capture) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    if (capture) input.capture = capture;
    input.onchange = () => resolve(input.files?.[0] || null);
    input.click();
  });
}

export function fileToBase64(file, maxDim = 1600, quality = 0.8) {
  return new Promise((resolve, reject) => {
    if (file.type === 'application/pdf') {
      const reader = new FileReader();
      reader.onload = () => resolve({ mime: file.type, data: String(reader.result).split(',')[1] });
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxDim / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * k;
      c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve({ mime: 'image/jpeg', data: c.toDataURL('image/jpeg', quality).split(',')[1] });
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export async function uploadMedia(type, booking_id, file) {
  const f = file || (await pickFile());
  if (!f) return null;
  const { mime, data } = await fileToBase64(f);
  const res = await api('POST', '/media', { type, booking_id, mime, data });
  return res.id;
}

export async function openMedia(id) {
  const res = await fetch('/api/v1/media/' + id, {
    headers: { Authorization: 'Bearer ' + getToken() }
  });
  if (!res.ok) throw new Error('Could not open file');
  const blob = await res.blob();
  window.open(URL.createObjectURL(blob), '_blank');
}

export function formatChatHtml(text) {
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br>');
}
