// Menu: denník, bestiár, pravidlá v skratke, odhlásenie.
import { obsah, esc, hlaska } from '../ui.js';
import { odhlas } from '../main.js';
import { obr, obrUrl } from '../ui.js';
import { api } from '../api.js';

// Frakcie podzemia: načítajú sa zvlášť (je to veľa textu). Čo hráč vidí, závisí od jeho reputácie.
function frakcieHtml(F) {
  const zoz = x => (x || []).map(t => `<small>• ${esc(t)}</small>`).join('<br>');
  const karta = f => `<details class="frakcia" style="--f:${esc(f.hud.farba)}"><summary><span class="frakcia-znak znak">${obr('frakcie', f.id, esc(f.hud.ikona))}</span> <b>${esc(f.nazov)}</b>
      <small class="slabe">${esc(f.reputacia.nazov)} (${f.reputacia.hodnota > 0 ? '+' : ''}${f.reputacia.hodnota})</small></summary>
    ${f.celyNazov ? `<p><small class="slabe">${esc(f.celyNazov)} · znak: ${esc(f.hud.znak)}</small></p>` : `<p><small class="slabe">Znak: ${esc(f.hud.znak)}</small></p>`}
    ${f.typ === 'mensia' ? `<p><small>${esc(f.kto)} ${esc(f.zivi)} ${esc(f.chce)}</small></p>` : `
    <p><small>${esc(f.ideologia)}</small></p>
    <p><small class="slabe">Vláda:</small> <small>${esc(f.vlada.typ)}. ${esc(f.vlada.rozhoduje)}</small></p>
    ${f.uzemie ? `<p><small class="slabe">Územie:</small> <small>🏠 <b>${esc(f.uzemie.hlavna)}</b>${f.uzemie.stanice.length > 1 ? ` + ${f.uzemie.stanice.slice(1).map(esc).join(', ')}` : ''} · ${f.uzemie.stanice.length} ${f.uzemie.stanice.length === 1 ? 'stanica' : f.uzemie.stanice.length < 5 ? 'stanice' : 'staníc'} · sila ${f.uzemie.sila}${f.uzemie.vodca ? ` · vedie ${esc(f.uzemie.vodca)}` : ''}</small></p>` : ''}
    <p><small class="slabe">Na čele:</small> <small><b>${esc(f.nastupnictvo.drzitel.meno)}</b> – ${esc(f.nastupnictvo.drzitel.popis)}</small></p>
    <p><small class="slabe">Nástupníctvo:</small> <small>${esc(f.nastupnictvo.pravidlo)} ${esc(f.nastupnictvo.priSmrti)}</small></p>
    ${f.nastupnictvo.nastupca ? `<p><small class="slabe">Najpravdepodobnejší nástupca:</small> <small><b>${esc(f.nastupnictvo.nastupca.meno)}</b> – ${esc(f.nastupnictvo.nastupca.popis)} ${esc(f.nastupnictvo.nebezpecenstvo)}</small></p>` : ''}
    <p><small class="slabe">Živí sa:</small> <small>${esc(f.zivi)}</small><br><small class="slabe">Bráni sa:</small> <small>${esc(f.brani)}</small></p>
    <p><small class="slabe">K novému človeku:</small> <small>${esc(f.novacik)}</small><br><small class="slabe">K cudzincovi v maske:</small> <small>${esc(f.hrac.cudzinec)}</small></p>
    <p><small class="slabe">Úlohy, ktoré dáva:</small><br>${zoz(f.hrac.ulohy)}</p>
    <p><small class="slabe">Čo sa u nich dá získať:</small><br>${zoz(f.hrac.tovar)}</p>
    ${f.problem ? `<p><small class="slabe">Čo ich trápi:</small> <small>${esc(f.problem)}</small></p>` : ''}
    ${f.tajomstvo ? `<p class="zatvorene"><small>🤫 ${esc(f.tajomstvo)}</small></p>` : ''}
    <p class="popis"><small>„${esc(f.uvitanie)}“</small></p>`}
    ${f.vztahy.length ? `<p><small class="slabe">Vzťahy:</small> ${f.vztahy.map(v => `<small class="dohoda">${esc(v.nazov)}: ${esc(v.text)}</small>`).join(' ')}</p>` : ''}
  </details>`;
  const C = F.clenstvo;
  const clen = C?.clen ? `<section class="karta"><h3>${esc(C.clen.frakcia.hud.ikona)} Tvoja frakcia: ${esc(C.clen.frakcia.nazov)}</h3>
      <p>Hodnosť: <b>${esc(C.clen.hodnost)}</b> (reputácia ${C.clen.reputacia})${C.clen.dalsia ? ` · ďalšia: ${esc(C.clen.dalsia.nazov)} od ${C.clen.dalsia.od}` : ''}</p>
      <p class="slabe"><small>Si občanom stanice ${esc(C.clen.hlavna)}. Reputáciu zvyšuješ prácou, darmi a úlohami na staniciach frakcie.
      ${C.clen.rada ? 'Ako radca môžeš vstúpiť do rady hlavnej stanice (Správa) – odtiaľ vedie cesta až k vedeniu frakcie.' : `Hodnosť ${esc(C.hodnosti.find(h => h.rada)?.nazov || '')} ti otvorí radu hlavnej stanice a cestu k vedeniu.`}</small></p>
      <button class="vedlajsie maly" id="frakcia-odchod">Odísť z frakcie</button></section>`
    : C?.vstup ? `<section class="karta"><h3>🏴 ${esc(C.vstup.nazov)} ťa môže prijať</h3>
      <p class="slabe"><small>Táto stanica patrí frakcii. Členstvo z teba urobí občana jej hlavnej stanice. Treba reputáciu aspoň ${C.vstup.prah} (máš ${C.vstup.reputacia}).</small></p>
      <button class="hlavne maly" id="frakcia-vstup" ${C.vstup.reputacia >= C.vstup.prah ? '' : 'disabled'}>Vstúpiť do frakcie</button></section>` : '';
  return clen + `<section class="karta"><h3>🏴 Frakcie podzemia</h3>
    <p class="slabe"><small>Čím vyššia reputácia, tým viac o frakcii vieš: od úrovne „${esc(F.urovne.find(u => u.od === F.priatelOd)?.nazov || '')}“ jej vnútorné problémy a nástupcu, od ${F.tajomstvoOd} jej tajomstvo a tajné dohody.</small></p>
    <h4>Veľké frakcie</h4>${F.frakcie.filter(f => f.typ === 'hlavna').map(karta).join('')}
    <h4>Menšie frakcie</h4>${F.frakcie.filter(f => f.typ === 'mensia').map(karta).join('')}</section>
    <section class="karta"><h3>☠️ Hrozby v tuneloch</h3>${F.hrozby.map(h => `<p>${obrUrl('hrozby', h.id) ? `<img class="obr miesto-obr" src="${obrUrl('hrozby', h.id)}" alt="" loading="lazy">` : ''}<b>${esc(h.nazov)}</b> <small class="slabe">nebezpečenstvo: ${esc(h.nebezpecenstvo)}</small><br><small>${esc(h.popis)}</small><br><small class="slabe">Čo z nich: ${esc(h.zdroj)}</small></p>`).join('')}</section>`;
}
// ---------- Atlas Zóny: zóny, anomálie a katalóg artefaktov ----------
const FARBA_TRIEDY = { bezny: '#a8b88a', neobvykly: '#7fb0d8', vzacny: '#b48ee0', velmi_vzacny: '#e0a04a', legendarny: '#e85a4a' };
let atlasFilter = 'vsetko', atlasOtvoreny = false;
function atlasHtml(A) {
  const b = A.burka;
  const burka = b ? `<div class="karta-burka">${obrUrl('ui', 'burka') ? `<img class="miesto-obr" src="${obrUrl('ui', 'burka')}" alt="" loading="lazy">` : ''}
    <b>🌩 ${b.stav === 'prebieha' ? 'Na povrchu zúri radiačná búrka' : 'Blíži sa radiačná búrka'}</b><br>
    <small>${b.stav === 'prebieha' ? `Skončí o ${Math.max(1, Math.round((b.koniec - Date.now()) / 60000))} min. Potom budú na povrchu nové artefakty.` : `Začne o ${Math.max(1, Math.round((b.zaciatok - Date.now()) / 60000))} min. Kto bude na povrchu, schytá ťažkú dávku.`}</small></div>` : '<p class="slabe"><small>Obloha je zatiaľ pokojná. Búrka sa ohlási v hlavičke hry.</small></p>';
  const zona = z => `<details class="zona-karta"><summary>${obrUrl('zony', z.id) ? `<img class="miesto-obr" src="${obrUrl('zony', z.id)}" alt="" loading="lazy">` : ''}
      <b>${z.povrch ? '🏚️' : '🕳️'} ${esc(z.nazov)}</b> <small class="slabe">${esc(z.stanica)}</small><br>
      <small><span class="nebezpecnost">${'☠'.repeat(z.nebezpecnost)}</span> · ☢ ${z.radiacia} · ${z.anomalie.map(a => `${obr('anomalie', a.id, a.ikona)} ${esc(a.nazov)}`).join(', ')}</small></summary>
    <p><small>${esc(z.popis)}</small></p>
    <p><small>Obnova artefaktov: ${esc(z.obnova)} · Strážia ju: ${z.strazcovia.map(esc).join(', ')}</small></p>
    <p><small>Môže tu vzniknúť: ${z.artefakty.map(a => `<span class="efekt" style="color:${FARBA_TRIEDY[a.rarita]};border-color:${FARBA_TRIEDY[a.rarita]}">${a.ikona ? esc(a.ikona) + ' ' : ''}${esc(a.nazov)} · ${esc(a.trieda)}${a.podmienka ? ` · ${esc(a.podmienka)}` : ''}</span>`).join(' ')}</small></p>
    <p class="slabe"><small>Choď na stanicu ${esc(z.stanica)} → Prieskum → ${esc(z.nazov)}.</small></p></details>`;
  const art = a => a.objaveny
    ? `<details class="artefakt-karta" style="--q:${FARBA_TRIEDY[a.rarita]}"><summary><span class="ikona">${obr('artefakty', a.id, esc(a.ikona), 'obr-ikona')}</span>
        <span><b>${esc(a.nazov)}</b><br><small style="color:${FARBA_TRIEDY[a.rarita]}">${esc(a.trieda)}</small> <small class="slabe">· ${esc(a.anomalia)}</small></span></summary>
        <p class="pribeh"><small>${esc(a.pribeh)}</small></p><p><small>${esc(a.popis)}</small></p>
        <div class="efekty-artefaktu">${a.efekty.map(e => `<span class="efekt ${e.schopnost ? 'schopnost' : e.dobre ? 'dobre' : 'zle'}">${esc(e.text)}</span>`).join('')}</div>
        <small class="slabe">💰 ${a.cena} · ${a.vaha} kg</small></details>`
    : `<div class="artefakt-karta neobjaveny" style="--q:${FARBA_TRIEDY[a.rarita]}"><span class="ikona">❔</span><span><b>???</b><br><small style="color:${FARBA_TRIEDY[a.rarita]}">${esc(a.trieda)}</small> <small class="slabe">· ${esc(a.anomalia)}</small></span></div>`;
  const zobraz = A.artefakty.filter(a => atlasFilter === 'vsetko' || (atlasFilter === 'objavene' ? a.objaveny : a.rarita === atlasFilter));
  return `<details class="karta atlas" ${atlasOtvoreny ? 'open' : ''}><summary>${obrUrl('ui', 'atlas-zony') ? `<img class="miesto-obr" src="${obrUrl('ui', 'atlas-zony')}" alt="" loading="lazy">` : ''}
    <h3>☢ Atlas Zóny <small class="slabe">artefakty ${A.objavene}/${A.spolu}${A.burka ? ' · 🌩' : ''}</small></h3></summary>${burka}
    <h4>Anomálne zóny</h4>${A.zony.map(zona).join('')}
    <h4>Anomálie</h4>
    <div class="anomalie-zoznam">${A.anomalie.map(a => `<details><summary>${obr('anomalie', a.id, a.ikona)} <b>${esc(a.nazov)}</b> <small class="slabe">· ${esc(a.typ)}</small></summary>
      ${obrUrl('anomalie', a.id) ? `<img class="miesto-obr" src="${obrUrl('anomalie', a.id)}" alt="" loading="lazy">` : ''}
      <p><small>${esc(a.popis)}</small></p><p class="slabe"><small>Zásah: ${a.poskodenie[0]}–${a.poskodenie[1]} (${esc(a.typ)}) · ☢ +${a.radiacia} pri prechode</small></p></details>`).join('')}</div>
    <h4>Artefakty <small class="slabe">objavené ${A.objavene}/${A.spolu}</small></h4>
    <div class="filtre-atlas">${[['vsetko', 'Všetky'], ['objavene', 'Objavené'], ['bezny', 'Bežné'], ['neobvykly', 'Neobvyklé'], ['vzacny', 'Vzácne'], ['velmi_vzacny', 'Epické'], ['legendarny', 'Legendárne']]
      .map(([id, n]) => `<button class="maly ${atlasFilter === id ? '' : 'vedlajsie'}" data-atlas="${id}">${n}</button>`).join('')}</div>
    <div class="artefakty-zoznam">${zobraz.map(art).join('') || '<p class="slabe"><small>Nič.</small></p>'}</div>
    ${A.synergie.length ? `<h4>Známe kombinácie</h4>${A.synergie.map(x => `<p><small class="${x.synergia ? 'zlato' : 'varovanie'}">${x.synergia ? '✦' : '⚠'} <b>${esc(x.nazov)}</b> (${x.artefakty.map(esc).join(' + ')}) – ${esc(x.popis)}</small></p>`).join('')}` : ''}
    <p class="slabe"><small>Artefakt sa ukáže v atlase, keď ho prvý raz držíš v rukách. Bez detektora nájdeš len bežné.</small></p>
  </details>`;
}
async function nacitajAtlas() {
  const el = document.getElementById('atlas');
  if (!el) return;
  try {
    const A = await api('GET', '/atlas');
    const vykresli = () => {
      el.innerHTML = atlasHtml(A);
      el.querySelectorAll('[data-atlas]').forEach(b => { b.onclick = () => { atlasFilter = b.dataset.atlas; vykresli(); }; });
      el.querySelector('details.atlas').ontoggle = e => { atlasOtvoreny = e.target.open; };
    };
    vykresli();
  } catch (e) { el.innerHTML = `<section class="karta"><p class="chyba">${esc(e.message)}</p></section>`; }
}

async function nacitajFrakcie() {
  const el = document.getElementById('frakcie');
  if (!el) return;
  try {
    el.innerHTML = frakcieHtml(await api('GET', '/frakcie'));
    for (const [id, cesta, otazka] of [['frakcia-vstup', '/frakcie/vstup', null], ['frakcia-odchod', '/frakcie/odchod', 'Naozaj odísť z frakcie? Reputácia klesne.']]) {
      const b = document.getElementById(id);
      if (b) b.onclick = async () => {
        if (otazka && !confirm(otazka)) return;
        try { const r = await api('POST', cesta); hlaska(r.sprava); nacitajFrakcie(); } catch (e) { hlaska(e.message, true); }
      };
    }
  }
  catch (e) { el.innerHTML = `<section class="karta"><p class="chyba">${esc(e.message)}</p></section>`; }
}

export function zobrazMenu(s) {
  obsah().innerHTML = `
    <section class="karta"><h3>📓 Denník</h3>${s.dennik.map(d => `<p><small class="slabe">${new Date(d.cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small><br>${esc(d.text)}</p>`).join('') || '<p class="slabe">Zatiaľ prázdny.</p>'}</section>
    <section class="karta"><h3>✨ Kronika vzácnych nálezov</h3><p class="slabe"><small>Čo našli obyvatelia metra.</small></p>
      ${s.kronika.map(n => `<p class="vzacny-nalez" style="--q:${n.rarita.farba}">${esc(n.ikona || '')} <b>${esc(n.predmet || '?')}</b> <small style="color:${n.rarita.farba}">${esc(n.rarita.nazov)}</small><br>
        <small class="slabe">${esc(n.hrac || 'niekto')} · ${esc(n.stanica || '')}${n.miesto ? `, ${esc(n.miesto)}` : ''} · ${new Date(n.cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small></p>`).join('') || '<p class="slabe">Zatiaľ nikto nič vzácne nenašiel.</p>'}</section>
    <div id="atlas"><section class="karta"><h3>☢ Atlas Zóny</h3><p class="slabe"><small>Načítavam…</small></p></section></div>
    <div id="frakcie"><section class="karta"><h3>🏴 Frakcie podzemia</h3><p class="slabe"><small>Načítavam…</small></p></section></div>
    <section class="karta"><h3>🐀 Bestiár</h3>${s.bestiar.map(n => `<p><b><span class="znak">${obr('nepriatelia', n.id, esc(n.ikona))}</span> ${esc(n.nazov)}</b> <small class="slabe">úroveň ${n.uroven}</small><br><small>${esc(n.popis)}</small></p>`).join('')}</section>
    <section class="karta"><h3>❓ Ako sa hrá</h3>
      <p><small><b>Prieskum</b> okolia stanice: vyber miesto (lekáreň dáva lieky, dielňa náradie, bunker vzácne veci). Zamknuté miesta treba otvoriť hodom, skryté najprv objaviť. Miesta sa vyplienia pre všetkých a pomaly obnovujú.</small></p>
      <p><small><b>Predmety</b> majú raritu (ako často sa vyskytujú), stav (zachovalosť) a pôvod. Predvojnové veci sú lepšie, ale staré. Poškodené jedlo môže otráviť, poškodená zbraň sa zasekáva.</small></p>
      <p><small><b>Dielňa:</b> zo surovín vyrobíš obväzy, náboje, filtre aj zbrane. Nepotrebné veci rozober na suroviny. Technické plány odomknú nové recepty.</small></p>
      <p><small><b>Hody k20:</b> k20 + atribút + skill/10 + bonusy proti obtiažnosti. Prirodzená 20 vždy uspeje, 1 vždy zlyhá. Čiastočný úspech sa podarí, ale niečo stojí.</small></p>
      <p><small><b>Boj:</b> máš 2 akčné body. Brokovnica je silná zblízka, puška zďaleka. Kryt chráni pred streľbou, na blízko nepomáha.</small></p>
      <p><small><b>Životy</b> sa na stanici dopĺňajú samé. Porážka ťa nezabije, ale prídeš o časť vecí z batohu.</small></p></section>
    <section class="karta"><button class="vedlajsie" id="odhlasit">Odhlásiť sa</button></section>`;
  document.getElementById('odhlasit').onclick = odhlas;
  nacitajFrakcie();
  nacitajAtlas();
}
