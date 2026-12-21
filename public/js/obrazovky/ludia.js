// Unikátne postavy (NPC): katalóg s podsekciami, profil postavy (len to, čo hráč objavil) a akcie:
// rozhovor, dar, osobná úloha, verbovanie, pridelenie práce. Všetko rozhoduje server.
import { obsah, esc, portret, ikonaPredmetu, obr, obrUrl, banner } from '../ui.js';
import { akcia } from '../main.js';
import { api } from '../api.js';
import { vybavaHtml, napojVybavu } from './npcVybava.js';

const PODSEKCIE = [
  ['tu', 'Na stanici'], ['zname', 'Známe postavy'], ['spolocnici', 'Moji spoločníci'], ['verbovatelne', 'Verbovateľné'],
  ['politicke', 'Politické osobnosti'], ['obchodnici', 'Obchodníci'], ['remeselnici', 'Remeselníci'], ['lekari', 'Lekári'],
  ['vojenske', 'Vojenské osobnosti'], ['nepriatelia', 'Nepriatelia'], ['zosnule', 'Zosnulé a nezvestné'], ['pribehy', 'Osobné príbehy'], ['vztahy', 'Vzťahy a kontakty'],
];
const PRACE = { odpocinok: 'Odpočinok', sprievod: 'Sprievod na prieskum', zber: 'Zber v okolí', dielna: 'Práca v dielni', osetrovna: 'Ošetrovňa', kuchyna: 'Kuchyňa' };
const ZDROJ = { klebety: ' · z klebiet', predmet: ' · z osobnej veci' };
const STAT = { sila: 'Sila', obratnost: 'Obratnosť', vydrz: 'Výdrž', inteligencia: 'Inteligencia', vnimanie: 'Vnímavosť', charizma: 'Charizma', technika: 'Technika', medicina: 'Medicína', boj: 'Boj', obchod: 'Obchod', remeslo: 'Remeslo', plizenie: 'Plíženie', prezitie: 'Prežitie', vyjednavanie: 'Vyjednávanie', vedenie: 'Vedenie ľudí' };
const ZIVOTOPIS = { predVojnou: 'Pred vojnou', katastrofa: 'Deň katastrofy', prveRoky: 'Prvé roky v metre', straty: 'Straty', teraz: 'Teraz', nedokoncene: 'Nedokončené záležitosti' };
const STAV = { zivy: '', zraneny: '🩹 zranený', zmizly: '❔ nezvestný', mrtvy: '✝ mŕtvy' };
const farbaVztahu = h => (h >= 55 ? '#7fc06a' : h >= 10 ? '#a8b88a' : h > -10 ? 'var(--slabe)' : h > -60 ? '#d07a3a' : '#c84a3a');

let podsekcia = 'tu';
let otvorene = sessionStorage.getItem('npc') || null;
let profil = null;          // načítaný profil otvorenej postavy
let darOtvoreny = false;

export function otvorPostavu(id) { otvorene = id; profil = null; sessionStorage.setItem('npc', id); }

function filtruj(s, zoznam) {
  switch (podsekcia) {
    case 'tu': return zoznam.filter(n => n.tu);
    case 'zname': return zoznam.filter(n => n.pozna);
    case 'spolocnici': return zoznam.filter(n => n.spolocnik?.moj);
    case 'verbovatelne': return zoznam.filter(n => n.pozna === 'stretnuta' && !n.spolocnik && n.stav !== 'mrtvy' && n.verbovatelny);
    case 'zosnule': return zoznam.filter(n => ['mrtvy', 'zmizly'].includes(n.stav));
    case 'pribehy': return zoznam.filter(n => n.uloha);
    case 'vztahy': return zoznam.filter(n => n.pozna === 'stretnuta').sort((a, b) => b.vztah.hodnota - a.vztah.hodnota);
    default: return zoznam.filter(n => n.kategorie.includes(podsekcia));
  }
}

// Zvyčajný deň postavy: dnešný rozvrh, iné dni ako rozbaľovacie.
function rozvrhHtml(r) {
  const den = bloky => `<ul class="rozvrh-den">${bloky.map(b => `<li><b>${esc(b.od)}</b><span>${esc(b.ikona)} ${esc(b.text)} <small class="slabe">· ${esc(b.miesto)}</small></span></li>`).join('')}</ul>`;
  return `<details><summary><small>🕐 Zvyčajný deň (dnes ${esc(r.dnes)})${r.chronotyp ? ` · ${r.chronotyp === 'sova' ? 'nočná sova' : 'ranné vtáča'}` : ''}</small></summary>
    ${den(r.bloky)}${r.ineDni.map(d => `<small class="slabe">V ${esc(d.den)}:</small>${den(d.bloky)}`).join('')}
    <small class="slabe">Časy sa deň čo deň trochu líšia. Herný deň trvá 4 skutočné hodiny.</small></details>`;
}

function karticka(n) {
  return `<button class="npc-karta" data-npc="${n.id}">
    <span class="npc-portret">${portret(n.portret, 52, ['postavy', n.id])}</span>
    <span class="npc-info"><b>${esc(n.meno)}</b> ${STAV[n.stav] ? `<small class="chyba">${STAV[n.stav]}</small>` : ''}
      <small>${esc(n.povolanie)} · ${esc(n.stanica)}${n.vzdialeny ? ' (mimo staníc)' : ''}</small>
      <small><span style="color:${farbaVztahu(n.vztah.hodnota)}">${esc(n.vztah.nazov)}${n.pozna === 'stretnuta' ? ` (${n.vztah.hodnota})` : ''}</span>
        ${n.pozna === 'pocuta' ? ' · len počul si o ňom' : ''}${n.spolocnik?.moj ? ` · 🤝 ${esc(PRACE[n.spolocnik.praca])}` : ''}${n.uloha === 'aktivna' ? ' · 📜 úloha' : ''}
        ${n.cinnost && n.tu ? ` · ${esc(n.cinnost.ikona)} ${esc(n.cinnost.text)}` : ''}</small></span></button>`;
}

function zoznamObrazovka(s) {
  const L = s.ludia;
  const zoznam = filtruj(s, L.postavy);
  obsah().innerHTML = `
    <section class="karta"><h3>👥 Unikátne postavy</h3>
      <p class="slabe"><small>Ľudia metra majú vlastné životy, názory a tajomstvá. Čím viac ti veria, tým viac ti povedia. Neobjavených postáv: ${L.neznamych}.</small></p>
      <div class="cipy">${PODSEKCIE.map(([id, n]) => `<button class="cip ${podsekcia === id ? 'aktivny' : ''}" data-pod="${id}">${esc(n)}</button>`).join('')}</div>
      <div class="zoznam">${zoznam.map(karticka).join('') || '<p class="slabe">Nikto.</p>'}</div>
    </section>
    ${podsekcia === 'tu' ? `<section class="karta"><h3>Ďalší obyvatelia stanice</h3><p class="slabe"><small>Bežní ľudia. Pracujú, vychovávajú deti a snažia sa prežiť.</small></p>
      ${s.obyvatelia.length ? s.obyvatelia.map(o => `<div class="riadok-predmetu obyvatel"><span class="npc-portret">${portret(o.portret, 40, ['ludia', o.obr])}</span><div><b>${esc(o.meno)}</b> <small>${o.vek} r., ${esc(o.povolanie)}${o.funkciaNazov ? ` · <b>${esc(o.funkciaNazov)}</b>` : ''}</small>${o.veta ? `<small class="popis">„${esc(o.veta)}“</small>` : ''}
        <details><summary><small>Príbeh${o.tajomstvo ? ' · 🤫 poznáš tajomstvo' : ''}</small></summary><small>${esc(o.pribeh)}</small>${o.zaznamy.length ? `<p><small class="slabe">Odvtedy:</small> ${o.zaznamy.map(z => `<small>• ${esc(z)}</small>`).join('')}</p>` : ''}${o.tajomstvo ? `<p><small class="slabe">Z klebiet vieš:</small> <small>${esc(o.tajomstvo)}</small></p>` : ''}</details></div></div>`).join('')
        : '<p class="slabe"><small>Na opustenej stanici nikto nežije.</small></p>'}
      <p class="slabe"><small>Tajomstvá obyvateľov sa dozvieš z klebiet na stanici.</small></p></section>` : ''}
    <section class="karta"><h3>📜 História sveta</h3>
      ${L.historia.map(h => `<p><small class="slabe">${new Date(h.cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small><br><small>${esc(h.text)}</small></p>`).join('') || '<p class="slabe"><small>Zatiaľ sa nestalo nič, čo by si pamätali všetci.</small></p>'}
    </section>`;
  obsah().querySelectorAll('[data-pod]').forEach(b => { b.onclick = () => { podsekcia = b.dataset.pod; zoznamObrazovka(s); }; });
  obsah().querySelectorAll('[data-npc]').forEach(b => { b.onclick = () => { otvorPostavu(b.dataset.npc); zobrazLudi(s); window.scrollTo(0, 0); }; });
}

const riadok = (nazov, hodnota) => (hodnota === null || hodnota === undefined ? `<p><small class="slabe">${nazov}: ??? </small></p>` : `<p><small class="slabe">${nazov}:</small> ${Array.isArray(hodnota) ? hodnota.map(esc).join(', ') : esc(hodnota)}</p>`);

function profilObrazovka(s, n) {
  const batoh = [...s.inventar.batoh, ...s.inventar.sklad];
  const u = n.uloha;
  const ulohaHtml = !u ? '' : `<section class="karta"><h3>📜 ${esc(u.nazov)}</h3>
    ${u.popis ? `<p>${esc(u.popis)}</p>` : `<p class="slabe"><small>O tomto ti zatiaľ nepovie. (vzťah aspoň ${u.potrebnaDovera})</small></p>`}
    ${u.stav === null && u.popis && n.tu ? '<button class="maly" id="prijmi">Prijať úlohu</button>' : ''}
    ${u.kroky.map(k => `<div class="krok ${k.hotovo ? 'ok' : ''}"><small>${k.hotovo ? '✔' : '▸'} ${esc(k.text)}${k.pocet ? ` (${k.pocet.mas}/${k.pocet.treba})` : ''}</small>
      ${k.moznosti ? `<div class="volby">${k.moznosti.map(m => `<button class="volba" data-volba="${m.index}"><span>${esc(m.text)}</span></button>`).join('')}</div>` : ''}
      ${!k.hotovo && !k.moznosti && ['doniest', 'naboje', 'nastanici'].includes(k.typ) ? '<button class="maly" id="pokracuj">Splniť krok</button>' : ''}</div>`).join('')}
    ${u.stav === 'hotova' ? `<p class="${u.koniec === 'zly' ? 'chyba' : 'ok'}"><small>Úloha skončila${u.koniec === 'zly' ? ' zle' : u.koniec === 'neutralny' ? '' : ' dobre'}.</small></p>` : ''}
    ${u.stav === 'zlyhala' ? '<p class="chyba"><small>Úloha zlyhala.</small></p>' : ''}</section>`;
  const nal = n.nalada;
  obsah().innerHTML = `
    <section class="karta"><button class="maly vedlajsie" id="spat">← Späť na zoznam</button>
      <div class="npc-hlavicka"><span class="npc-portret velky">${portret(n.portret, 96, ['postavy', n.id])}</span>
        <div><h2>${esc(n.meno)}</h2>
          <small>${n.vek ? `${n.vek} r. · ` : ''}${esc(n.povolanie)}${n.povolanieKedysi ? ` (kedysi ${esc(n.povolanieKedysi)})` : ''}</small><br>
          <small>${esc(n.stanica)}${n.frakcia ? ` · <span style="color:${esc(n.frakcia.hud.farba)}">${esc(n.frakcia.hud.ikona)} ${esc(n.frakcia.nazov)}</span>` : ''}${STAV[n.stav] ? ` · <span class="chyba">${STAV[n.stav]}</span>` : ''}</small><br>
          <small>Vzťah: <b style="color:${farbaVztahu(n.vztah.hodnota)}">${esc(n.vztah.nazov)} (${n.vztah.hodnota})</b></small>${n.cinnost ? `<br><small>Teraz: ${esc(n.cinnost.ikona)} ${esc(n.cinnost.text)} · ${esc(n.cinnost.miesto.nazov)}</small>` : ''}</div></div>
      <p class="pribeh">${esc(n.vzhlad)}</p>
      <p><small class="slabe">Hlas:</small> <small>${esc(n.hlas)}</small></p>
      <p><small class="slabe">Charakteristické:</small> <small>${n.znaky.map(esc).join(', ')}</small></p>
      ${n.tu && n.stav !== 'mrtvy' ? `<div class="tlacidla">
        <button class="maly" id="rozhovor">💬 Rozhovor</button>
        <button class="maly vedlajsie" id="darBtn">🎁 Darovať</button>
        ${n.verbovanie ? '<button class="maly vedlajsie" id="verbuj">🤝 Naverbovať</button>' : ''}</div>` : n.vzdialeny ? `<p class="slabe"><small>Žije mimo staníc (${esc(n.stanica)}). Stretneš ho, keď príde na niektorú stanicu, alebo pri prieskume okolia jeho domova.</small></p>` : n.stav === 'zivy' ? '<p class="slabe"><small>Teraz nie je na tvojej stanici.</small></p>' : ''}
      ${n.rozvrh ? rozvrhHtml(n.rozvrh) : ''}
      ${darOtvoreny ? `<div class="zoznam">${batoh.length ? batoh.map(x => `<button class="riadok-predmetu" data-dar="${x.id}">${ikonaPredmetu(x)}<div><b>${esc(x.nazov)}</b><small>${esc(x.rarita.nazov)}${x.stav ? ` · ${esc(x.stav.nazov)}` : ''} · 💰 ${x.hodnoty.obchodna}</small></div></button>`).join('') : '<p class="slabe">Nemáš čo darovať.</p>'}</div>` : ''}
      ${n.verbovanie ? `<p><small class="slabe">Verbovanie:</small> <small>${esc(n.verbovanie.podmienka)}${n.verbovanie.mzda ? ` Mzda ${n.verbovanie.mzda} 💰/deň.` : ''}</small>${n.verbovanie.chyby.length ? `<br><small class="chyba">Ešte treba: ${n.verbovanie.chyby.map(esc).join(', ')}</small>` : ''}</p>` : ''}
      ${n.spolocnik?.moj ? `<h4>🤝 Pracuje pre teba</h4><div class="cipy">${['odpocinok', 'sprievod', ...n.prace.map(x => x.id)].map(id => `<button class="cip ${n.spolocnik.praca === id ? 'aktivny' : ''}" data-praca="${id}">${esc(PRACE[id])}</button>`).join('')}<button class="cip" data-praca="prepustit">Prepustiť</button></div>
        ${n.specializacia ? `<p><small>${esc(n.specializacia.nazov)} – na prieskume: ${esc(n.specializacia.popis)}</small></p>` : ''}` : n.spolocnik ? '<p class="slabe"><small>Pracuje pre iného hráča.</small></p>' : ''}
    </section>
    ${n.temy.length && n.tu ? `<section class="karta"><h3>💬 Témy</h3><div class="volby">${n.temy.map(t => `<button class="volba ${t.dostupna ? '' : 'vedlajsie'}" data-tema="${t.id}" ${t.dostupna ? '' : 'disabled'}><span>${esc(t.otazka)}</span>${t.dostupna ? '' : '<small>Ešte ti o tom nepovie.</small>'}</button>`).join('')}</div></section>` : ''}
    ${ulohaHtml}
    <section class="karta"><h3>Osobnosť a názory</h3>
      ${riadok('Typ', n.typ)}${riadok('Povaha', n.osobnost)}${riadok('Silné stránky', n.silne)}${riadok('Slabé stránky', n.slabe)}
      ${riadok('Strachy', n.strachy)}${riadok('Túžby', n.tuzby)}${riadok('Zásady', n.moralka)}${riadok('Viera', n.viera)}
      ${n.politika ? `<p><small class="slabe">Politika:</small> ${esc(n.politika.smer)} – <small>${esc(n.politika.popis)}</small></p>` : riadok('Politika', null)}
      ${riadok('Narodil sa', n.narodenie)}
      ${n.obluba ? `<p><small class="slabe">Poteší ho:</small> <small>${[...n.obluba.predmety, ...n.obluba.kategorie].map(esc).join(', ')}</small></p>` : ''}
      ${nal ? `<p><small class="slabe">Nálada:</small> <small>strach ${nal.strach} · stres ${nal.stres} · morálka ${nal.moral} · spokojnosť ${nal.spokojnost}</small></p>` : ''}
    </section>
    <section class="karta"><h3>Životný príbeh</h3>${Object.entries(ZIVOTOPIS).map(([k, nazov]) => n.zivotopis[k] ? `<p><small class="slabe">${nazov}${ZDROJ[n.zivotopisZdroj?.[k]] || ''}</small><br>${esc(n.zivotopis[k])}</p>` : `<p><small class="slabe">${nazov}: ??? – povie ti, keď ti bude viac dôverovať. Niečo sa dá zistiť aj z klebiet na stanici.</small></p>`).join('')}</section>
    ${n.osobnyPredmet ? `<section class="karta"><h3>Osobná vec</h3>${n.osobnyPredmet.skryty ? `<p class="slabe"><small>Nosí so sebou niečo, na čom mu veľmi záleží. Ukáže ti to pri dôvere ${n.osobnyPredmet.od} alebo keď bude s tebou.</small></p>` : `<p>${esc(n.osobnyPredmet.ikona)} <b>${esc(n.osobnyPredmet.nazov)}</b><br><small>${esc(n.osobnyPredmet.popis)}</small></p><p><small class="slabe">${esc(n.osobnyPredmet.pribeh)}</small></p>`}</section>` : ''}
    ${n.vybava ? `<section class="karta"><h3>Výbava${n.spravujem ? ' (spravuješ ju)' : ''}</h3>${vybavaHtml(n.vybava, n.spravujem, s.inventar)}</section>` : ''}
    <section class="karta"><h3>Tajomstvá</h3>${n.tajomstva.map(t => `<p>🔓 ${esc(t.text)}</p>`).join('')}${n.skrytychTajomstiev ? `<p class="slabe"><small>🔒 ${n.skrytychTajomstiev}× niečo, čo ti zatiaľ nepovedal.</small></p>` : ''}${!n.tajomstva.length && !n.skrytychTajomstiev ? '<p class="slabe"><small>Žiadne, o ktorých by si vedel.</small></p>' : ''}</section>
    <section class="karta"><h3>Schopnosti ${n.statistikyPresne ? '' : '<small class="slabe">(odhad – presné čísla uvidíš pri dôvere 30)</small>'}</h3>
      ${n.specializacia ? `<p><small>Špecializácia: <b>${esc(n.specializacia.nazov)}</b></small></p>` : ''}
      <div class="stat-mriezka">${Object.entries(STAT).map(([k, nazov]) => `<small><span class="slabe">${nazov}</span> ${n.statistiky[k] === null ? '???' : esc(n.statistiky[k])}</small>`).join('')}</div>
      ${n.skilly?.length ? `<h4>Zručnosti (1–10)</h4><div class="stat-mriezka">${n.skilly.map(x => `<small><span class="slabe">${esc(x.nazov)}</span> ${x.hodnota ?? '?'}</small>`).join('')}</div>` : ''}</section>
    ${n.vztahy.length ? `<section class="karta"><h3>Vzťahy</h3>${n.vztahy.map(v => `<p><small><b>${esc(v.meno)}</b> – ${esc(v.typ)}${STAV[v.stav] ? ` (${STAV[v.stav]})` : ''}: ${esc(v.popis)}</small></p>`).join('')}</section>` : ''}
    ${n.spomienky.length ? `<section class="karta"><h3>Čo si o tebe pamätá</h3>${n.spomienky.map(m => `<p><small>${m.zmena > 0 ? '👍' : '👎'} ${esc(m.text)}</small></p>`).join('')}</section>` : ''}`;
  napojVybavu(obsah(), () => { profil = null; });
  const $ = id => document.getElementById(id);
  $('spat').onclick = () => { otvorene = null; profil = null; darOtvoreny = false; sessionStorage.removeItem('npc'); zobrazLudi(s); };
  const po = r => { profil = null; return r?.sprava || r; };
  if ($('rozhovor')) $('rozhovor').onclick = () => { profil = null; akcia('/npc/rozhovor', { npc: n.id }, r => `${n.meno}: „${r.pozdrav}“${r.posuny?.length ? ` (úloha: ${r.posuny.join(', ')})` : ''}`); };
  if ($('darBtn')) $('darBtn').onclick = () => { darOtvoreny = !darOtvoreny; profilObrazovka(s, n); };
  if ($('verbuj')) $('verbuj').onclick = () => { profil = null; akcia('/npc/naverbuj', { npc: n.id }, po); };
  if ($('prijmi')) $('prijmi').onclick = () => { profil = null; akcia('/npc/uloha/prijmi', { npc: n.id }, po); };
  if ($('pokracuj')) $('pokracuj').onclick = () => { profil = null; akcia('/npc/uloha/pokracuj', { npc: n.id }, po); };
  obsah().querySelectorAll('[data-volba]').forEach(b => { b.onclick = () => { obsah().querySelectorAll('[data-volba]').forEach(x => { x.disabled = true; }); profil = null; akcia('/npc/uloha/pokracuj', { npc: n.id, volba: Number(b.dataset.volba) }, po); }; });
  obsah().querySelectorAll('[data-tema]').forEach(b => { b.onclick = () => { profil = null; akcia('/npc/rozhovor', { npc: n.id, tema: b.dataset.tema }, r => `${n.meno}: „${r.odpoved}“`); }; });
  obsah().querySelectorAll('[data-dar]').forEach(b => { b.onclick = () => { darOtvoreny = false; profil = null; akcia('/npc/daruj', { npc: n.id, predmet: Number(b.dataset.dar) }, po); }; });
  obsah().querySelectorAll('[data-praca]').forEach(b => { b.onclick = () => { profil = null; akcia('/npc/prirad', { npc: n.id, praca: b.dataset.praca }, po); }; });
}

export async function zobrazLudi(s) {
  // verbovateľnosť pre podsekciu (len postavy so sekciou verbovanie)
  if (!otvorene) return zoznamObrazovka(s);
  if (!profil || profil.id !== otvorene) {
    obsah().innerHTML = '<section class="karta"><p class="slabe">Načítavam…</p></section>';
    try { profil = (await api('GET', '/npc/' + encodeURIComponent(otvorene))).profil; }
    catch (e) { otvorene = null; sessionStorage.removeItem('npc'); return zoznamObrazovka(s); }
  }
  profilObrazovka(s, profil);
}
