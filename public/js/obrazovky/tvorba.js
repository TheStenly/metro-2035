// Tvorba postavy po krokoch (GAME_DESIGN §2.1). Rozpracované voľby sa pamätajú v sessionStorage.
import { obsah, esc, hlaska, portret, PORTRET_VOLBY, obrUrl } from '../ui.js';
const obrKarty = (kat, id) => (obrUrl(kat, id) ? `<img class="miesto-obr" src="${obrUrl(kat, id)}" alt="" loading="lazy">` : '');
import { api } from '../api.js';

let D = null;
const KLUC = 'metroTvorba';
let v = JSON.parse(sessionStorage.getItem(KLUC) || 'null') || { krok: 0, meno: '', portret: {}, zivot: null, prveRoky: {}, povolanie: null, atributy: {} };
const uloz = () => sessionStorage.setItem(KLUC, JSON.stringify(v));

export async function zobrazTvorbu(obnov) {
  if (!D) { try { D = await api('GET', '/tvorba'); } catch (e) { return hlaska(e.message, true); } }
  const T = D.tvorba, A = D.atributy;
  const kroky = ['meno', 'zivot', ...T.prveRoky.map(u => 'rok:' + u.id), 'povolanie', 'atributy', 'zaciatok', 'suhrn'];
  const k = kroky[v.krok];
  const minute = Object.values(v.atributy).reduce((a, b) => a + b, 0);
  const mozeDalej = {
    meno: v.meno.trim().length >= 2, zivot: !!v.zivot, povolanie: !!v.povolanie,
    atributy: minute === A.bodyNaRozdanie, zaciatok: true, suhrn: true,
  }[k] ?? !!v.prveRoky[k.slice(4)];
  let html = '';

  if (k === 'meno') {
    html = `<h2>Kto si?</h2>
      <label>Meno, pod ktorým ťa poznajú v podzemí<input id="meno" maxlength="20" value="${esc(v.meno)}" placeholder="napr. Stano"></label>
      <div class="portret-editor"><div class="portret-velky">${portret(v.portret, 180)}</div>
        <div class="portret-volby">${Object.entries(PORTRET_VOLBY).map(([kl, moz]) => `
          <div class="volba-riadok"><button data-p="${kl}" data-s="-1">‹</button><span>${esc(moz[v.portret[kl] || 0])}</span><button data-p="${kl}" data-s="1">›</button></div>`).join('')}
          <button class="vedlajsie maly" id="nahodne">🎲 Náhodne</button></div></div>`;
  } else if (k === 'zivot') {
    html = `<h2>Život pred vojnou</h2><p class="slabe">Čím si bol v roku 2013? Dostaneš +1 k atribútu, skúsenosti a jednu vec.</p>
      <div class="karty">${T.zivoty.map(z => `<button class="vyber ${v.zivot === z.id ? 'zvolena' : ''}" data-zivot="${z.id}">
        ${obrKarty('zivoty', z.id)}<b>${esc(z.nazov)}</b><small>${esc(z.popis)}</small>
        <small class="stitky">+1 ${esc(A.atributy.find(a => a.id === z.atribut).nazov)} · ${Object.entries(z.skilly).map(([s, n]) => `${esc(D.skilly.find(x => x.id === s).nazov)} +${n}`).join(' · ')} · ${esc(D.predmety[z.predmet]?.ikona || '')} ${esc(D.predmety[z.predmet]?.nazov || '')}</small></button>`).join('')}</div>`;
  } else if (k.startsWith('rok:')) {
    const u = T.prveRoky.find(x => x.id === k.slice(4));
    html = `<h2>${esc(u.nazov)}</h2><p class="pribeh">${esc(u.text)}</p>
      <div class="karty jeden">${u.moznosti.map(m => `<button class="vyber ${v.prveRoky[u.id] === m.id ? 'zvolena' : ''}" data-rok="${u.id}" data-moznost="${m.id}">
        <span>${esc(m.text)}</span>
        <small class="stitky">${Object.entries(m.skilly || {}).map(([s, n]) => `${esc(D.skilly.find(x => x.id === s).nazov)} +${n}`).join(' · ')}${m.rys ? ` · rys: ${esc(T.rysy.find(r => r.id === m.rys).nazov)}` : ''}${m.naboje ? ` · 💰 +${m.naboje}` : ''}</small></button>`).join('')}</div>
      <p class="slabe"><small>Tvoje rozhodnutia určia, na ktorej stanici začneš.</small></p>`;
  } else if (k === 'povolanie') {
    html = `<h2>Povolanie</h2><p class="slabe">Určí, v čom budeš najlepší. Robiť môžeš všetko, ale v svojom odbore lepšie. Za každú úroveň dostaneš bod do stromu schopností.</p>
      <div class="karty">${D.povolania.map(p => `<button class="vyber ${v.povolanie === p.id ? 'zvolena' : ''}" data-povolanie="${p.id}">
        ${obrKarty('povolania', p.id)}<b>${p.ikona} ${esc(p.nazov)}</b><small>${esc(p.popis)}</small><small class="stitky">✦ ${esc(p.pasivnePopis)}</small>
        <small class="slabe">${p.vetvy.map(x => esc(x.nazov)).join(' · ')}</small></button>`).join('')}</div>`;
  } else if (k === 'atributy') {
    const zivot = T.zivoty.find(z => z.id === v.zivot);
    html = `<h2>Atribúty</h2><p class="slabe">Rozdeľ <b>${A.bodyNaRozdanie - minute}</b> zostávajúcich bodov. Všetky začínajú na ${A.zaklad}, najviac ${A.maxNaStarte}. Hodnota 10 = priemer, každé 2 body nad 10 = +1 k hodom.</p>
      <div class="atributy-editor">${A.atributy.map(a => {
        const n = v.atributy[a.id] || 0, bonus = zivot.atribut === a.id ? 1 : 0;
        return `<div class="atr-riadok"><div><b>${esc(a.nazov)}</b><small>${esc(a.popis)}</small></div>
          <div class="atr-ovl"><button data-a="${a.id}" data-s="-1" ${n ? '' : 'disabled'}>−</button><b>${A.zaklad + n + bonus}</b>
          <button data-a="${a.id}" data-s="1" ${minute < A.bodyNaRozdanie && A.zaklad + n < A.maxNaStarte ? '' : 'disabled'}>+</button></div></div>`;
      }).join('')}</div>`;
  } else if (k === 'zaciatok') {
    const z = v.zaciatok || 'pribeh';
    html = `<h2>Kde začneš?</h2><p class="slabe">Veľké frakcie majú každá jednu hlavnú stanicu. Kto začne u nich, je hneď ich nováčikom a môže sa prepracovať až do vedenia.</p>
      <div class="karty jeden">${D.zaciatky.map(m => `<button class="vyber ${z === m.id ? 'zvolena' : ''}" data-zaciatok="${esc(m.id)}">
        ${m.frakcia ? obrKarty('frakcie', m.frakcia) : ''}<b>${esc(m.nazov)}</b><small>${esc(m.popis)}</small></button>`).join('')}</div>`;
  } else {
    const p = D.povolania.find(x => x.id === v.povolanie), z = T.zivoty.find(x => x.id === v.zivot);
    const body = {};
    for (const u of T.prveRoky) for (const [s, n] of Object.entries(u.moznosti.find(m => m.id === v.prveRoky[u.id]).stanice || {})) body[s] = (body[s] || 0) + n;
    const zac = v.zaciatok || 'pribeh', zm = D.zaciatky.find(m => m.id === zac);
    const st = zac.startsWith('frakcia:') ? D.stanice.find(s => s.id === D.zaciatky.find(m => m.id === zac).stanica) : zac === 'pribeh' ? D.stanice.slice().sort((a, b) => (body[b.id] || 0) - (body[a.id] || 0))[0] : null;
    html = `<h2>${esc(v.meno)}</h2><div class="suhrn">${portret(v.portret, 140)}<div>
      <p>${esc(z.nazov)} pred vojnou, dnes <b>${p.ikona} ${esc(p.nazov)}</b>.</p>
      ${st ? `<p>📍 Začínaš na stanici <b>${esc(st.nazov)}</b>.</p><p class="slabe"><small>${esc(st.popis)}</small></p>` : `<p>📍 ${esc(zm.nazov)}</p><p class="slabe"><small>${esc(zm.popis)}</small></p>`}</div></div>
      <p class="slabe"><small>Rok 2035. Brána sa za tebou zatvára. Od tejto chvíle sa staráš sám o seba.</small></p>`;
  }

  obsah().innerHTML = `<div class="tvorba">
    <div class="kroky">${kroky.map((_, i) => `<span class="${i < v.krok ? 'hotovy' : i === v.krok ? 'aktualny' : ''}"></span>`).join('')}</div>
    <div class="karta">${html}</div>
    <div class="tlacidla-dole"><button class="vedlajsie" id="spat" ${v.krok ? '' : 'disabled'}>Späť</button>
      <button class="hlavne" id="dalej" ${mozeDalej ? '' : 'disabled'}>${k === 'suhrn' ? 'Zostúpiť do metra' : 'Ďalej'}</button></div></div>`;

  const prekresli = () => { uloz(); zobrazTvorbu(obnov); };
  const q = s => obsah().querySelectorAll(s);
  document.getElementById('meno')?.addEventListener('input', e => { v.meno = e.target.value; uloz(); document.getElementById('dalej').disabled = v.meno.trim().length < 2; });
  q('[data-p]').forEach(b => { b.onclick = () => { const n = PORTRET_VOLBY[b.dataset.p].length; v.portret[b.dataset.p] = ((v.portret[b.dataset.p] || 0) + Number(b.dataset.s) + n) % n; prekresli(); }; });
  document.getElementById('nahodne')?.addEventListener('click', () => { for (const [kl, m] of Object.entries(PORTRET_VOLBY)) v.portret[kl] = Math.floor(Math.random() * m.length); prekresli(); });
  q('[data-zivot]').forEach(b => { b.onclick = () => { v.zivot = b.dataset.zivot; prekresli(); }; });
  q('[data-rok]').forEach(b => { b.onclick = () => { v.prveRoky[b.dataset.rok] = b.dataset.moznost; prekresli(); }; });
  q('[data-zaciatok]').forEach(b => { b.onclick = () => { v.zaciatok = b.dataset.zaciatok; prekresli(); }; });
  q('[data-povolanie]').forEach(b => { b.onclick = () => { v.povolanie = b.dataset.povolanie; prekresli(); }; });
  q('[data-a]').forEach(b => { b.onclick = () => { v.atributy[b.dataset.a] = Math.max(0, (v.atributy[b.dataset.a] || 0) + Number(b.dataset.s)); prekresli(); }; });
  document.getElementById('spat').onclick = () => { v.krok--; prekresli(); };
  document.getElementById('dalej').onclick = async () => {
    if (k !== 'suhrn') { v.krok++; return prekresli(); }
    try {
      await api('POST', '/postava', { meno: v.meno, portret: v.portret, zivot: v.zivot, prveRoky: v.prveRoky, povolanie: v.povolanie, atributy: v.atributy, zaciatok: v.zaciatok || 'pribeh' });
      sessionStorage.removeItem(KLUC);
      v = { krok: 0, meno: '', portret: {}, zivot: null, prveRoky: {}, povolanie: null, atributy: {} };
      sessionStorage.setItem('sekcia', 'stanica');
      obnov();
    } catch (e) { hlaska(e.message, true); }
  };
  window.scrollTo(0, 0);
}
