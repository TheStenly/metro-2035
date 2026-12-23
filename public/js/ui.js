// Pomocné funkcie pre obrazovky.
import { vzhladData, kresliPostavu } from './vzhlad.js';
export const obsah = () => document.getElementById('obsah');
export function esc(t) { return String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[z])); }

let casovac;
export function hlaska(text, chyba = false) {
  const el = document.getElementById('hlaska');
  el.textContent = text;
  el.className = chyba ? 'chyba' : '';
  el.hidden = false;
  clearTimeout(casovac);
  casovac = setTimeout(() => { el.hidden = true; }, 3200);
}
export function formatCasu(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}
export const pruh = (hodnota, max, trieda = '') =>
  `<div class="pruh ${trieda}"><span style="width:${Math.max(0, Math.min(100, (hodnota / max) * 100))}%"></span><b>${hodnota} / ${max}</b></div>`;
export const znamienko = n => (n >= 0 ? '+' + n : String(n));

// ---------- Obrázky (public/obrazky/<kategória>/<id>.webp|png|jpg) ----------
// Server pošle zoznam nahraných obrázkov. Kde obrázok je, ukáže sa; kde nie je, ostáva doterajšia ikona.
let OBR = {};
export function nastavObrazky(zoznam) { OBR = zoznam || {}; }
export function obrUrl(kat, id) {
  const f = id && OBR[kat]?.[id];
  return f ? `obrazky/${kat}/${encodeURIComponent(f)}` : null;
}
// Prvý existujúci obrázok z niekoľkých možností: [['tunely', 'a__b'], ['tunely', 'linka-B']].
export const obrUrlZ = moznosti => moznosti.map(([k, i]) => obrUrl(k, i)).find(Boolean) || null;
export function obr(kat, id, nahrada = '', trieda = '') {
  const u = obrUrl(kat, id);
  return u ? `<img class="obr ${trieda}" src="${u}" alt="" loading="lazy" decoding="async">` : nahrada;
}
// Široký obrázok na vrch karty (stanica, miesto, udalosť…). Bez obrázka nič.
export function banner(url, trieda = '') {
  return url ? `<div class="banner ${trieda}"><img src="${url}" alt="" loading="lazy" decoding="async"></div>` : '';
}
// Ikona predmetu: obrázok podľa ID definície, inak emoji. (Riadok inventára má číselné id a definíciu v 'definicia'.)
export function ikonaPredmetu(x) {
  const id = typeof x?.id === 'string' ? x.id : x?.definicia;
  // Artefakty majú vlastný priečinok obrázkov (obrazky/artefakty), ostatné veci obrazky/predmety.
  return `<span class="ikona">${obr(obrUrl('artefakty', id) ? 'artefakty' : 'predmety', id, esc(x?.ikona || ''), 'obr-ikona')}</span>`;
}

// Portrét postavy (SVG skladané z vrstiev: tvar tváre, pleť, vlasy, brada, oči, jazva, špina).
const PLET = ['#e9c9a8', '#d8ad86', '#b98760', '#8d5f3e', '#5f3d27'];
const VLASY = ['#1e1a17', '#4a3324', '#7a5530', '#b08a4f', '#8a8a8a', '#d8d2c4'];
// obrazok = ['postavy', id] alebo ['ludia', id]: ak je nahraný, ukáže sa namiesto kresleného portrétu.
export function portret(p = {}, velkost = 120, obrazok = null) {
  const u = obrazok ? obrUrl(obrazok[0], obrazok[1]) : null;
  if (u) return `<img class="obr obr-portret" src="${u}" alt="Portrét" width="${velkost}" height="${velkost}" loading="lazy" decoding="async">`;
  // Vrstvy vzhľadu zo servera (ten istý systém pre hráča, NPC aj obyvateľov). Kým nie sú načítané, kreslí sa starý portrét.
  if (vzhladData()) return kresliPostavu(p, {}, { velkost, hlava: true, trieda: 'portret' });
  const plet = PLET[p.plet || 0], vlasy = VLASY[p.farbaVlasov || 0];
  const tvar = [[34, 42], [36, 40], [32, 44], [38, 41]][p.tvar || 0];
  const vrstvaVlasov = [
    '',
    `<path d="M16 40 Q50 0 84 40 Q80 22 50 18 Q20 22 16 40Z" fill="${vlasy}"/>`,
    `<path d="M14 46 Q14 8 50 10 Q86 8 86 46 Q80 26 50 24 Q20 26 14 46Z" fill="${vlasy}"/>`,
    `<path d="M18 36 Q50 4 82 36 L84 70 Q78 40 50 30 Q22 40 16 70Z" fill="${vlasy}"/>`,
    `<path d="M30 20 Q50 0 70 20 Q62 14 50 14 Q38 14 30 20Z" fill="${vlasy}"/>`,
    `<path d="M15 44 Q16 12 50 12 Q84 12 85 44 L88 88 Q80 50 74 34 Q50 26 26 34 Q20 50 12 88Z" fill="${vlasy}"/>`,
    `<rect x="44" y="6" width="12" height="22" rx="4" fill="${vlasy}"/>`,
  ][p.vlasy || 0];
  const brada = [
    '',
    `<path d="M30 66 Q50 92 70 66 Q66 80 50 84 Q34 80 30 66Z" fill="${vlasy}" opacity=".85"/>`,
    `<path d="M40 70 Q50 78 60 70 L58 82 Q50 86 42 82Z" fill="${vlasy}" opacity=".9"/>`,
    `<path d="M36 62 Q50 58 64 62 Q60 66 50 64 Q40 66 36 62Z" fill="${vlasy}"/>`,
    `<path d="M26 56 Q30 90 50 92 Q70 90 74 56 Q70 74 50 76 Q30 74 26 56Z" fill="${vlasy}" opacity=".9"/>`,
  ][p.brada || 0];
  const oci = [
    '<circle cx="40" cy="47" r="3"/><circle cx="60" cy="47" r="3"/>',
    '<path d="M35 47 h10 M55 47 h10" stroke="#1b1612" stroke-width="2.5" stroke-linecap="round"/>',
    '<ellipse cx="40" cy="47" rx="4" ry="2.5"/><ellipse cx="60" cy="47" rx="4" ry="2.5"/><path d="M34 41 l10 2 M66 41 l-10 2" stroke="#1b1612" stroke-width="2"/>',
    '<circle cx="40" cy="47" r="3.5"/><circle cx="60" cy="47" r="3.5"/><circle cx="41" cy="46" r="1" fill="#fff"/><circle cx="61" cy="46" r="1" fill="#fff"/>',
  ][p.oci || 0];
  const jazva = ['', '<path d="M58 38 L68 58" stroke="#7a2f25" stroke-width="2"/>', '<path d="M32 56 L44 62" stroke="#7a2f25" stroke-width="2"/>', '<path d="M46 30 L52 44 M49 33 l-3 2 M50 38 l-3 2" stroke="#7a2f25" stroke-width="1.6"/>'][p.jazva || 0];
  const spina = ['', '<ellipse cx="34" cy="60" rx="7" ry="4" fill="#3b2d22" opacity=".35"/>', '<ellipse cx="64" cy="36" rx="9" ry="5" fill="#3b2d22" opacity=".35"/><ellipse cx="38" cy="62" rx="6" ry="3" fill="#3b2d22" opacity=".3"/>'][p.spina || 0];
  return `<svg class="portret" viewBox="0 0 100 100" width="${velkost}" height="${velkost}" role="img" aria-label="Portrét">
    <rect width="100" height="100" fill="#2b241e"/><path d="M0 100 Q50 70 100 100Z" fill="#3a3129"/>
    <path d="M22 100 Q50 78 78 100Z" fill="#4a3f33"/>
    <ellipse cx="50" cy="52" rx="${tvar[0]}" ry="${tvar[1]}" fill="${plet}" stroke="#1b1612" stroke-width="1.5"/>
    ${spina}<g fill="#1b1612">${oci}</g>
    <path d="M48 52 Q46 60 50 62" stroke="#1b1612" stroke-width="1.4" fill="none"/>
    <path d="M42 70 Q50 73 58 70" stroke="#1b1612" stroke-width="1.6" fill="none"/>
    ${jazva}${brada}${vrstvaVlasov}
  </svg>`;
}

// Farba kategórie predmetu (dlaždice v inventári a v obchode). Neznáma kategória = „ostatné“.
const FARBY_KATEGORII = {
  jedlo: '#8f7a3e', lieky: '#a84335', zbrane: '#7d8189', municia: '#c77b36', naradie: '#5f7f9a',
  suroviny: '#71845c', brnenie: '#6c5f50', oblecenie: '#6c5f50', ochrana: '#6c5f50', batohy: '#6c5f50',
  artefakty: '#8b6ab8', dokumenty: '#b58b45', voda: '#4f7f8f',
};
// Vstup: kategória (reťazec) alebo celý predmet – nápoje (podkategória „napoje“) majú farbu vody.
export const farbaKategorie = k => (typeof k === 'object' && k ? (k.podkategoria === 'napoje' ? FARBY_KATEGORII.voda : FARBY_KATEGORII[k.kategoria]) : FARBY_KATEGORII[k]) || '#5a544c';
export const nazovKategorie = x => (x.podkategoria === 'napoje' ? 'voda' : ({ suroviny: 'materiály', naradie: 'náradie', municia: 'munícia' }[x.kategoria] || x.kategoria));
