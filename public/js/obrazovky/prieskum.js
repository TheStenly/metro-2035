// Prieskum okolia stanice: výber dĺžky, odpočet, udalosť s voľbou (k20), výsledok.
import { obsah, esc, formatCasu } from '../ui.js';
import { akcia } from '../main.js';

let odpocet;
const VYSLEDOK = { kritickyUspech: 'Kritický úspech!', uspech: 'Úspech', ciastocny: 'Čiastočný úspech', neuspech: 'Neúspech', kritickyNeuspech: 'Kritický neúspech!' };
const hodText = h => `k20: ${h.k20} ${h.bonus >= 0 ? '+' : '−'} ${Math.abs(h.bonus)} = ${h.spolu} vs ${h.dc} → ${VYSLEDOK[h.vysledok]}`;

export function zobrazPrieskum(s) {
  clearInterval(odpocet);
  const pr = s.prieskum, a = pr.aktivna, rozdiel = s.cas - Date.now();   // posun hodín prehliadača voči serveru
  let hlavna = '';
  if (pr.udalost) {
    const u = pr.udalost;
    hlavna = `<section class="karta udalost"><h3>📜 ${esc(u.nazov)}</h3><p class="pribeh">${esc(u.text)}</p>
      <div class="volby">${u.volby.map(v => `<button class="volba ${v.skill ? '' : 'vedlajsie'}" data-volba="${v.index}"><span>${esc(v.text)}</span>
        ${v.skill ? `<small>🎲 ${esc(v.skill)} · DC ${v.dc} · tvoj bonus ${v.bonus >= 0 ? '+' : ''}${v.bonus} · úspech ${v.sance.uspech} %</small>` : ''}</button>`).join('')}</div></section>`;
  } else if (a?.stav === 'prebieha') {
    hlavna = `<section class="karta prieskum-bezi"><h3>🔦 ${esc(pr.zona.nazov)}</h3>
      <p>Prechádzaš ${esc(pr.zona.nazov.toLowerCase())}. Môžeš zatvoriť hru, prieskum beží ďalej na serveri.</p>
      <div class="odpocet" id="odpocet"></div>
      <button class="hlavne" id="vyhodnot" hidden>Vrátiť sa a pozrieť korisť</button></section>`;
  } else {
    hlavna = `<section class="karta"><h3>🔦 ${esc(pr.zona.nazov)}</h3><p>${esc(pr.zona.popis)}</p>
      <p class="slabe"><small>Výnos zóny: ${pr.zona.vynos} % · Môžeš stretnúť: ${pr.zona.nepriatelia.map(esc).join(', ')}</small></p>
      <div class="karty">${pr.dlzky.map(d => `<button class="vyber" data-dlzka="${d.id}"><b>${esc(d.nazov)} – ${formatCasu(d.trvanieMs)}</b>
        <small>${d.hody}× korisť · nebezpečenstvo ${Math.round(d.stretnutie * 100)} % · +${d.xp} XP</small></button>`).join('')}</div>
      ${s.postava.zivoty < s.postava.maxZivoty * 0.5 ? '<p class="varovanie">Si zranený. Na prieskume ťa môže čakať boj.</p>' : ''}
      ${!s.inventar.vybava.hlavna ? '<p class="slabe"><small>Tip: so strelnou zbraňou a nábojmi sa bojuje oveľa ľahšie.</small></p>' : ''}</section>`;
  }
  const v = pr.posledny;
  const vysledok = v && !a ? `<section class="karta vysledok">
    <h3>Výsledok prieskumu</h3>
    ${(v.sprava || []).map(t => `<p><small>${esc(t)}</small></p>`).join('')}
    ${v.udalost ? `<div class="udalost-vysledok ${v.udalost.uspech ? 'ok' : 'zle'}"><b>${esc(v.udalost.nazov)}: ${esc(v.udalost.volba)}</b>
      ${v.udalost.hod ? `<p class="hod"><span class="k20">${v.udalost.hod.k20}</span> ${esc(hodText(v.udalost.hod))}</p>` : ''}
      <p>${esc(v.udalost.text)}</p>${v.udalost.zranenie ? `<small>🩸 −${v.udalost.zranenie} životov${v.udalost.ciastocny ? ' (cena čiastočného úspechu)' : ''}</small>` : ''}</div>` : ''}
    ${v.boj ? `<div class="udalost-vysledok ${v.boj.koniec === 'vyhra' ? 'ok' : 'zle'}"><b>${v.boj.koniec === 'vyhra' ? '⚔ Vyhral si boj' : v.boj.koniec === 'utek' ? '🏃 Utiekol si' : '☠ Prehral si boj – polovica koristi ostala v tuneli'}</b>
      ${v.boj.stratene?.length ? `<small>Stratené z batohu: ${v.boj.stratene.map(x => `${x.ikona} ${esc(x.nazov)} ×${x.n}`).join(', ')}</small>` : ''}</div>` : ''}
    <p><b>Získal si:</b> ${v.ziskane.length || v.naboje ? [...(v.naboje ? [`💰 ${v.naboje}`] : []), ...v.ziskane.map(x => `${x.ikona} ${esc(x.nazov)} ×${x.n}`)].join(', ') : 'nič'} · ⭐ +${v.xp} XP</p>
    ${v.nezmestilo.length ? `<p class="varovanie">Nezmestilo sa do batohu a ostalo ležať: ${v.nezmestilo.map(x => `${esc(x.nazov)} ×${x.n}`).join(', ')}</p>` : ''}
    ${v.novaUroven ? `<p class="level-up">🎉 Nová úroveň ${v.novaUroven}! Choď do záložky Postava.</p>` : ''}
  </section>` : '';

  obsah().innerHTML = hlavna + vysledok;
  obsah().querySelectorAll('[data-dlzka]').forEach(b => { b.onclick = () => akcia('/prieskum/zacni', { dlzka: b.dataset.dlzka }, 'Vyrážaš do tmy.'); });
  obsah().querySelectorAll('[data-volba]').forEach(b => { b.onclick = () => { obsah().querySelectorAll('[data-volba]').forEach(x => { x.disabled = true; }); akcia('/prieskum/udalost', { volba: Number(b.dataset.volba) }); }; });
  if (a?.stav === 'prebieha') {
    const el = document.getElementById('odpocet'), btn = document.getElementById('vyhodnot');
    btn.onclick = () => { btn.disabled = true; akcia('/prieskum/vyhodnot', {}); };
    const tik = () => {
      const zostava = a.koniec - (Date.now() + rozdiel);
      const celkom = a.koniec - a.zaciatok;
      el.innerHTML = zostava > 0 ? `<b>${formatCasu(zostava)}</b><div class="pruh"><span style="width:${100 - (zostava / celkom) * 100}%"></span></div>` : '<b>Hotovo</b>';
      btn.hidden = zostava > 0;
      if (zostava <= 0) clearInterval(odpocet);
    };
    tik();
    odpocet = setInterval(() => { if (!document.getElementById('odpocet')) return clearInterval(odpocet); tik(); }, 1000);
  }
}
