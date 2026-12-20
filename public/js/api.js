// Komunikácia so serverom. Token si prehliadač pamätá v localStorage.
const KLUC = 'metro2035Token';
export const token = () => localStorage.getItem(KLUC);
export const ulozToken = t => localStorage.setItem(KLUC, t);
export const zmazToken = () => localStorage.removeItem(KLUC);

export async function api(metoda, cesta, telo) {
  const hlavicky = { 'Content-Type': 'application/json' };
  if (token()) hlavicky.Authorization = 'Bearer ' + token();
  const r = await fetch('/api' + cesta, { method: metoda, headers: hlavicky, body: telo ? JSON.stringify(telo) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(d.chyba || 'Niečo sa pokazilo.'); e.status = r.status; throw e; }
  return d;
}
