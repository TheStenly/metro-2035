// Tvorba postavy: životný príbeh po krokoch (vzhľad → vek → etapy pred vojnou → 2013 → roky v metre → 2035 → meno).
// Všetky kroky, možnosti a bonusy sú v data/hrac/tvorba.json. Prehliadač počíta len náhľad – rovnakou funkciou
// ako server (spolocne/tvorba-vypocet.mjs). Server voľby overí a postavu vypočíta znova sám.
// Rozpracované voľby sa pamätajú v sessionStorage (obnovenie stránky nič nezmaže).
import { obsah, esc, hlaska, obrUrl } from '../ui.js';
import { api } from '../api.js';
import { kresliPostavu, nastavVzhladData } from '../vzhlad.js';
import { vypocitajPostavu, krokyPreVek, typPovahy } from '../spolocne/tvorba-vypocet.mjs';

let D = null;
const KLUC = 'metroTvorba2';
const novy = () => ({ krok: 0, najdalej: 0, jazyk: localStorage.getItem('jazyk') || 'sk', vzhlad: {}, vek: null, kroky: {}, meno: '' });
let v = JSON.parse(sessionStorage.getItem(KLUC) || 'null') || novy();
const uloz = () => sessionStorage.setItem(KLUC, JSON.stringify(v));

// Texty rozhrania (texty príbehu sú v JSON).
const UI = {
  sk: { spat: 'Späť', dalej: 'Ďalej', zostup: 'Zostúpiť do metra', nahodne: '🎲 Náhodne', vek: 'Vek', stanica: 'Stanica', vlastnosti: 'Vlastnosti', zrucnosti: 'Zručnosti',
    reputacia: 'Reputácia', vybava: 'Výbava', povaha: 'Povaha', povolanie: 'Povolanie', naboje: 'náboje', nahlad: 'Tvoja postava', etapy: 'Etapy pred vojnou',
    zamknute: '🔒 Odomkne úspech', meno: 'Meno (2 až 20 znakov)', pribeh: 'Tvoj príbeh', balicek: 'Štartový balíček', nic: '—', rokov: 'rokov', vyber: 'Vyber si jednu možnosť.' },
  en: { spat: 'Back', dalej: 'Next', zostup: 'Descend into the metro', nahodne: '🎲 Random', vek: 'Age', stanica: 'Station', vlastnosti: 'Attributes', zrucnosti: 'Skills',
    reputacia: 'Reputation', vybava: 'Gear', povaha: 'Personality', povolanie: 'Profession', naboje: 'rounds', nahlad: 'Your character', etapy: 'Pre-war stages',
    zamknute: '🔒 Unlocked by achievement', meno: 'Name (2 to 20 characters)', pribeh: 'Your story', balicek: 'Starting kit', nic: '—', rokov: 'years', vyber: 'Pick one option.' },
};
const L = () => UI[v.jazyk] || UI.sk;
const t = o => (o && typeof o === 'object' ? o[v.jazyk] || o.sk : o ?? '');
const nazovAtr = id => { const a = D.atributy.atributy.find(x => x.id === id); return v.jazyk === 'en' ? a.nazovEn : a.nazov; };
const nazovZr = id => { const s = D.skilly.skilly.find(x => x.id === id); return v.jazyk === 'en' ? s.nazovEn : s.nazov; };
const znam = n => (n > 0 ? `+${n}` : `${n}`);
// 1 náboj, 2–4 náboje, 5+ nábojov (anglicky rounds).
const naboje = n => (v.jazyk === 'en' ? `${n} ${n === 1 ? 'round' : 'rounds'}` : `${n} ${n === 1 ? 'náboj' : n >= 2 && n <= 4 ? 'náboje' : 'nábojov'}`);
const P = () => ({ atributy: D.atributy, skilly: D.skilly, povolania: D.povolania });

// Zoznam krokov pre aktuálny vek: vzhľad, vek, kroky príbehu, meno.
function zoznamKrokov() {
  const T = D.tvorba;
  const pribeh = v.vek ? krokyPreVek(T, v.vek) : T.kroky.filter(k => !k.veky);
  return [{ id: 'vzhlad', faza: T.obrazovky.vzhlad.faza }, { id: 'vek', faza: T.obrazovky.vek.faza }, ...pribeh.map(k => ({ id: k.id, faza: k.faza, krok: k })), { id: 'meno', faza: T.obrazovky.meno.faza }];
}

// Farebné štítky s bonusmi jednej možnosti (alebo veku).
function stitky(m) {
  const s = [];
  for (const [k, n] of Object.entries(m.atributy || {})) s.push(`<span class="stitok atr">${znam(n)} ${esc(nazovAtr(k))}</span>`);
  for (const [k, n] of Object.entries(m.zrucnosti || {})) s.push(`<span class="stitok zr">${znam(n)} ${esc(nazovZr(k))}</span>`);
  for (const [k, n] of Object.entries(m.reputacia || {})) { const f = D.frakcie[k]; s.push(`<span class="stitok rep ${n > 0 ? 'plus' : 'minus'}" style="--f:${esc(f.farba)}">${esc(f.ikona)} ${esc(f.nazov)} ${znam(n)}</span>`); }
  for (const [k, n] of Object.entries(m.povaha || {})) if (n) { const os = D.tvorba.osi[k]; s.push(`<span class="stitok pov">${esc(t(n > 0 ? os.max : os.min))}</span>`); }
  if (m.naboje) s.push(`<span class="stitok nab">💰 +${naboje(m.naboje)}</span>`);
  return s.join('');
}

// Živý náhľad: počíta sa rovnakou funkciou ako na serveri (prisne = false → zatiaľ vybrané kroky).
function nahlad() {
  const T = D.tvorba, r = v.vek ? vypocitajPostavu(T, P(), { vek: v.vek, kroky: v.kroky }, false) : null;
  const balicek = r?.balicek ? T.balicky[r.balicek] : null;
  const kresba = {};
  if (balicek) for (const [slot, id] of Object.entries(balicek.vybava)) if (D.predmety[id]?.kresba) kresba[slot] = D.predmety[id].kresba;
  const zr = r ? Object.entries(r.zrucnosti).filter(([, n]) => n > 0) : [];
  const rep = r ? Object.entries(r.reputacia).filter(([, n]) => n) : [];
  const povaha = r ? T.povahy.find(x => x.id === r.povaha) : null;
  const pov = r ? D.povolania.find(x => x.id === r.povolanie) : null;
  const os = id => {
    const h = r?.osi[id] || 0, O = T.osi[id], proc = Math.max(0, Math.min(100, 50 + h * 8));
    return `<div class="os"><small>${esc(t(O.min))}</small><div class="os-pruh"><i style="left:${proc}%"></i></div><small>${esc(t(O.max))}</small></div>`;
  };
  return `<div class="nahlad-postava">${kresliPostavu(v.vzhlad, kresba, { velkost: 120 })}</div>
    <div class="nahlad-udaje">
      <p><b>${esc(v.meno || '…')}</b>${r ? ` · ${r.vek} ${L().rokov}` : ''}</p>
      ${r?.stanica ? `<p><small class="slabe">${L().stanica}:</small> <b>${esc(D.stanice[r.stanica].nazov)}</b> <small class="linka">${esc(D.stanice[r.stanica].linka)}</small></p>` : ''}
      ${pov ? `<p><small class="slabe">${L().povolanie}:</small> ${esc(pov.ikona || '')} ${esc(pov.nazov)}</p>` : ''}
      <h4>${L().vlastnosti}</h4>
      <div class="nahlad-atr">${D.atributy.atributy.map(a => `<span><small>${esc(nazovAtr(a.id))}</small><b>${r ? r.atributy[a.id] : D.atributy.zaklad}</b></span>`).join('')}</div>
      <h4>${L().zrucnosti}</h4>
      <p>${zr.length ? zr.map(([k, n]) => `<span class="stitok zr">${esc(nazovZr(k))} ${n}</span>`).join(' ') : `<small class="slabe">${L().nic}</small>`}</p>
      ${rep.length ? `<h4>${L().reputacia}</h4><p>${rep.map(([k, n]) => `<span class="stitok rep ${n > 0 ? 'plus' : 'minus'}" style="--f:${esc(D.frakcie[k].farba)}">${esc(D.frakcie[k].ikona)} ${esc(D.frakcie[k].nazov)} ${znam(n)}</span>`).join(' ')}</p>` : ''}
      <h4>${L().vybava}</h4>
      <p><small>💰 ${naboje(r ? r.naboje : T.startNaboje)}${balicek ? ` · ${esc(t(balicek.nazov))}: ${[...Object.values(balicek.vybava), ...Object.keys(balicek.inventar)].map(id => `${esc(D.predmety[id].ikona || '')} ${esc(D.predmety[id].nazov)}${balicek.inventar[id] > 1 ? ` ×${balicek.inventar[id]}` : ''}`).join(', ')}` : ''}</small></p>
      <h4>${L().povaha}${povaha ? `: <span class="zlato">${esc(t(povaha.nazov))}</span>` : ''}</h4>
      ${Object.keys(T.osi).map(os).join('')}
    </div>`;
}

// Obsah stredu podľa kroku.
function stred(k) {
  const T = D.tvorba;
  if (k.id === 'vzhlad') {
    const mam = new Set((D.uspechy || []).filter(u => u.ziskany).map(u => u.id));
    return `<h2>${esc(t(T.obrazovky.vzhlad.otazka))}</h2><p class="slabe">${esc(t(T.obrazovky.vzhlad.popis))}</p>
      <div class="vzhlad-editor"><div class="vzhlad-postava">${kresliPostavu(v.vzhlad, {}, { velkost: 170 })}</div>
      <div class="portret-volby">${T.vzhlad.vrstvy.map(vr => {
        const m = vr.moznosti.find(x => x.id === v.vzhlad[vr.id]) || vr.moznosti[0];
        const zamok = m.uspech && !mam.has(m.uspech) ? D.uspechy.find(u => u.id === m.uspech) : null;
        return `<div class="volba-riadok"><button data-vrstva="${vr.id}" data-smer="-1" aria-label="‹">‹</button>
          <span><small class="slabe">${esc(t(vr.nazov))}</small><br>${esc(t(m.nazov))}${zamok ? `<br><small class="zamok">${L().zamknute}: ${esc(t(zamok.nazov))}</small>` : ''}</span>
          <button data-vrstva="${vr.id}" data-smer="1" aria-label="›">›</button></div>`;
      }).join('')}
      <button class="vedlajsie maly" id="nahodne">${L().nahodne}</button></div></div>`;
  }
  if (k.id === 'vek') {
    return `<h2>${esc(t(T.obrazovky.vek.otazka))}</h2><p class="slabe">${esc(t(T.obrazovky.vek.popis))}</p>
      <div class="karty">${T.veky.map(x => {
        const etapy = krokyPreVek(T, x.id).filter(y => y.faza === 'pred_vojnou').map(y => t(y.otazka));
        return `<button class="vyber ${v.vek === x.id ? 'zvolena' : ''}" data-vek="${x.id}">${obrUrl('tvorba', `vek-${x.id}`) ? `<img class="miesto-obr" src="${obrUrl('tvorba', `vek-${x.id}`)}" alt="" loading="lazy">` : ''}
          <b>${esc(t(x.nazov))}</b><small>${esc(t(x.text))}</small><span class="stitky-riadok">${stitky(x)}</span>
          <small class="slabe">${L().etapy}: ${etapy.length}</small></button>`;
      }).join('')}</div>`;
  }
  if (k.id === 'meno') {
    const r = vypocitajPostavu(T, P(), { vek: v.vek, kroky: v.kroky }, false);
    const povaha = T.povahy.find(x => x.id === r.povaha);
    return `<h2>${esc(t(T.obrazovky.meno.otazka))}</h2>
      <label>${L().meno}<input id="meno" maxlength="${T.meno.max}" value="${esc(v.meno)}" autocomplete="off"></label>
      <div class="povaha-karta"><b class="zlato">${esc(t(povaha.nazov))}</b><p><small>${esc(t(povaha.popis))}</small></p></div>
      <h3>${L().pribeh}</h3>
      <div class="pribeh-zhrnutie">${r.pribeh.map(x => {
        const kr = T.kroky.find(y => y.id === x.krok), m = kr.moznosti.find(y => y.id === x.moznost);
        return `<p><small class="slabe">${esc(t(T.fazy.find(f => f.id === kr.faza).nazov))}</small><br><b>${esc(t(m.nazov))}.</b> <small>${esc(t(m.text))}</small></p>`;
      }).join('')}</div>`;
  }
  const kr = k.krok;
  return `<h2>${esc(t(kr.otazka))}</h2>
    <div class="karty">${kr.moznosti.map(m => {
      const img = obrUrl('tvorba', `${kr.id}-${m.id}`);
      const start = kr.typ === 'start' ? `<small class="slabe">🚇 ${esc(D.stanice[m.stanica].nazov)} (${esc(D.stanice[m.stanica].linka)}) · ${L().balicek}: <b>${esc(t(T.balicky[m.balicek].nazov))}</b> – ${esc(t(T.balicky[m.balicek].popis))}</small>` : '';
      return `<button class="vyber ${v.kroky[kr.id] === m.id ? 'zvolena' : ''}" data-krok="${kr.id}" data-moznost="${m.id}">${img ? `<img class="miesto-obr" src="${img}" alt="" loading="lazy">` : ''}
        <b>${esc(t(m.nazov))}</b><small>${esc(t(m.text))}</small>${start}<span class="stitky-riadok">${stitky(m)}</span></button>`;
    }).join('')}</div>`;
}

// Je aktuálny krok hotový (Ďalej funguje až po výbere)?
function hotovy(k) {
  const T = D.tvorba;
  if (k.id === 'vzhlad') {
    const mam = new Set((D.uspechy || []).filter(u => u.ziskany).map(u => u.id));
    return T.vzhlad.vrstvy.every(vr => { const m = vr.moznosti.find(x => x.id === v.vzhlad[vr.id]) || vr.moznosti[0]; return !m.uspech || mam.has(m.uspech); });
  }
  if (k.id === 'vek') return !!v.vek;
  if (k.id === 'meno') return v.meno.trim().length >= T.meno.min && v.meno.trim().length <= T.meno.max;
  return k.krok.moznosti.some(m => m.id === v.kroky[k.id]);
}

export async function zobrazTvorbu(obnov) {
  if (!D) {
    try { D = await api('GET', '/tvorba'); nastavVzhladData(D.tvorba.vzhlad); }
    catch (e) { return hlaska(e.message, true); }
  }
  const T = D.tvorba, kroky = zoznamKrokov();
  v.krok = Math.min(v.krok, kroky.length - 1);
  v.najdalej = Math.min(Math.max(v.najdalej || 0, v.krok), kroky.length - 1);
  const k = kroky[v.krok], ok = hotovy(k), posledny = v.krok === kroky.length - 1;

  // Časová os: fázy a bodky krokov; na hotový krok sa dá kliknúť a vrátiť sa.
  const os = T.fazy.map(f => {
    const bodky = kroky.map((x, i) => ({ x, i })).filter(({ x }) => x.faza === f.id);
    if (!bodky.length) return '';
    const aktivna = k.faza === f.id;
    return `<div class="faza ${aktivna ? 'aktivna' : ''}"><small>${esc(t(f.nazov))}</small><div class="bodky">${bodky.map(({ i }) =>
      `<button class="bodka ${i < v.krok ? 'hotovy' : ''} ${i === v.krok ? 'aktualny' : ''}" data-skok="${i}" ${i <= v.najdalej ? '' : 'disabled'} aria-label="${i + 1}"></button>`).join('')}</div></div>`;
  }).join('');

  obsah().innerHTML = `<div class="tvorba2">
    <div class="casova-os">${os}<button class="vedlajsie maly jazyk" id="jazyk">${v.jazyk === 'sk' ? 'EN' : 'SK'}</button></div>
    <div class="tvorba-telo">
      <section class="karta tvorba-stred">${stred(k)}</section>
      <aside class="karta tvorba-nahlad"><h3>${L().nahlad}</h3>${nahlad()}</aside>
    </div>
    <div class="tlacidla-dole"><button class="vedlajsie" id="spat" ${v.krok ? '' : 'disabled'}>${L().spat}</button>
      <button class="hlavne" id="dalej" ${ok ? '' : 'disabled'}>${posledny ? L().zostup : L().dalej}</button></div></div>`;

  const prekresli = () => { uloz(); zobrazTvorbu(obnov); };
  const q = s => obsah().querySelectorAll(s);
  q('[data-skok]').forEach(b => { b.onclick = () => { v.krok = Number(b.dataset.skok); prekresli(); }; });
  document.getElementById('jazyk').onclick = () => { v.jazyk = v.jazyk === 'sk' ? 'en' : 'sk'; localStorage.setItem('jazyk', v.jazyk); prekresli(); };
  // Vzhľad: šípky prechádzajú všetky možnosti (aj zamknuté – ukáže sa, čím sa odomknú), Náhodne vyberá len odomknuté.
  q('[data-vrstva]').forEach(b => { b.onclick = () => {
    const vr = T.vzhlad.vrstvy.find(x => x.id === b.dataset.vrstva), n = vr.moznosti.length;
    const i = Math.max(0, vr.moznosti.findIndex(x => x.id === v.vzhlad[vr.id]));
    v.vzhlad[vr.id] = vr.moznosti[(i + Number(b.dataset.smer) + n) % n].id; prekresli();
  }; });
  document.getElementById('nahodne')?.addEventListener('click', () => {
    const mam = new Set((D.uspechy || []).filter(u => u.ziskany).map(u => u.id));
    for (const vr of T.vzhlad.vrstvy) { const volne = vr.moznosti.filter(m => !m.uspech || mam.has(m.uspech)); v.vzhlad[vr.id] = volne[Math.floor(Math.random() * volne.length)].id; }
    prekresli();
  });
  q('[data-vek]').forEach(b => { b.onclick = () => { v.vek = b.dataset.vek; v.najdalej = v.krok; prekresli(); }; });
  q('[data-krok]').forEach(b => { b.onclick = () => { v.kroky[b.dataset.krok] = b.dataset.moznost; prekresli(); }; });
  document.getElementById('meno')?.addEventListener('input', e => {
    v.meno = e.target.value; uloz();
    document.getElementById('dalej').disabled = !hotovy(k);
    const n = document.querySelector('.nahlad-udaje b'); if (n) n.textContent = v.meno || '…';
  });
  document.getElementById('spat').onclick = () => { v.krok--; prekresli(); };
  document.getElementById('dalej').onclick = async () => {
    if (!posledny) { v.krok++; v.najdalej = Math.max(v.najdalej, v.krok); return prekresli(); }
    try {
      const kroky2 = Object.fromEntries(krokyPreVek(T, v.vek).map(x => [x.id, v.kroky[x.id]]));
      await api('POST', '/postava', { meno: v.meno, vzhlad: v.vzhlad, vek: v.vek, kroky: kroky2 });
      sessionStorage.removeItem(KLUC);
      v = novy();
      sessionStorage.setItem('sekcia', 'stanica');
      obnov();
    } catch (e) { hlaska(e.message, true); }
  };
  window.scrollTo(0, 0);
}

// Editor vzhľadu pre obrazovku Postava (zmena vzhľadu neskôr). Vráti HTML a funkciu na pripojenie udalostí.
export function editorVzhladu(T, uspechy, vzhlad, kresba, jazyk = 'sk') {
  const mam = new Set(uspechy.filter(u => u.ziskany).map(u => u.id));
  const tt = o => (o && typeof o === 'object' ? o[jazyk] || o.sk : o ?? '');
  return `<div class="vzhlad-editor"><div class="vzhlad-postava">${kresliPostavu(vzhlad, kresba, { velkost: 150 })}</div>
    <div class="portret-volby">${T.vrstvy.map(vr => {
      const m = vr.moznosti.find(x => x.id === vzhlad[vr.id]) || vr.moznosti[0];
      const zamok = m.uspech && !mam.has(m.uspech) ? uspechy.find(u => u.id === m.uspech) : null;
      return `<div class="volba-riadok"><button data-vrstva="${vr.id}" data-smer="-1">‹</button>
        <span><small class="slabe">${esc(tt(vr.nazov))}</small><br>${esc(tt(m.nazov))}${zamok ? `<br><small class="zamok">🔒 ${esc(tt(zamok.nazov))}: ${esc(tt(zamok.popis))}</small>` : ''}</span>
        <button data-vrstva="${vr.id}" data-smer="1">›</button></div>`;
    }).join('')}</div></div>`;
}
