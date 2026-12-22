// Kreslenie postavy z vrstiev vzhľadu (data/hrac/tvorba.json → vzhlad).
// Každá vrstva má SVG útržok; oblečenie, maska, prilba a batoh sa kreslia podľa výbavy.
// Ak autor nahrá obrázok vrstvy (public/obrazky/vzhlad/<vrstva>-<id>.png), použije sa namiesto SVG.
import { obrUrl } from './ui.js';

let V = null;   // dáta vzhľadu zo servera
export const nastavVzhladData = v => { V = v; };
export const vzhladData = () => V;

// Starý portrét (čísla z kartotéky NPC a obyvateľov) → id možností. Nový vzhľad (id) ostane, chýbajúce vrstvy = prvá možnosť.
export function prevedVzhlad(p = {}) {
  const v = {};
  if (!V) return v;
  const stare = { oci: p.oci, brada: p.brada, vlasy: p.vlasy, nos: p.tvar, usta: p.jazva, pozadie: p.spina };
  for (const vr of V.vrstvy) {
    const volne = vr.moznosti.filter(m => !m.uspech);
    if (typeof p[vr.id] === 'string' && vr.moznosti.some(m => m.id === p[vr.id])) v[vr.id] = p[vr.id];
    else v[vr.id] = volne[(Number(stare[vr.id]) || 0) % volne.length].id;
  }
  return v;
}

const doplnFarby = (svg, f) => svg.replace(/\{(\w+)\}/g, (m, k) => f[k] ?? m);
// Vrstva ako obrázok (ak ho autor nahral), inak SVG útržok.
function vrstva(kat, id, svg, f) {
  const u = obrUrl('vzhlad', `${kat}-${id}`);
  return u ? `<image href="${u}" x="0" y="0" width="100" height="150"/>` : doplnFarby(svg, f);
}

// vzhlad = { vrstva: idMoznosti }, kresba = { slot: { tvar, farba } } z výbavy
// moznosti: { velkost (šírka v px), hlava: true = len hlava (portrét do zoznamov) }
export function kresliPostavu(vzhlad, kresba = {}, { velkost = 120, hlava = false, trieda = '' } = {}) {
  if (!V) return '';
  const v = prevedVzhlad(vzhlad);
  const zvolene = V.vrstvy.map(vr => ({ vr, m: vr.moznosti.find(x => x.id === v[vr.id]) || vr.moznosti[0] }));
  const f = { ...V.farby };
  for (const { m } of zvolene) Object.assign(f, m.premenne || {});
  const vyb = slot => (kresba[slot] && V.vybava[slot]?.[kresba[slot].tvar] ? doplnFarby(V.vybava[slot][kresba[slot].tvar], { ...f, farba: kresba[slot].farba || '#555' }) : '');
  const casti = [
    ...zvolene.filter(z => z.vr.zaTelom).map(z => vrstva(z.vr.id, z.m.id, z.m.svg, f)),
    vyb('batoh'), doplnFarby(V.zaklad.telo, f), vyb('telo'), vyb('brnenie'), doplnFarby(V.zaklad.hlava, f),
    ...zvolene.filter(z => !z.vr.zaTelom).map(z => vrstva(z.vr.id, z.m.id, z.m.svg, f)),
    vyb('maska'), vyb('hlava'),
  ];
  const box = hlava ? '22 6 56 56' : V.viewBox;
  const vyska = hlava ? velkost : Math.round(velkost * 1.5);
  return `<svg class="postava-svg ${trieda}" viewBox="${box}" width="${velkost}" height="${vyska}" role="img" aria-label="Postava">${casti.join('')}</svg>`;
}
