// Menu: denník, bestiár, pravidlá v skratke, odhlásenie.
import { obsah, esc } from '../ui.js';
import { odhlas } from '../main.js';

export function zobrazMenu(s) {
  obsah().innerHTML = `
    <section class="karta"><h3>📓 Denník</h3>${s.dennik.map(d => `<p><small class="slabe">${new Date(d.cas).toLocaleString('sk-SK', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</small><br>${esc(d.text)}</p>`).join('') || '<p class="slabe">Zatiaľ prázdny.</p>'}</section>
    <section class="karta"><h3>🐀 Bestiár</h3>${s.bestiar.map(n => `<p><b>${esc(n.ikona)} ${esc(n.nazov)}</b> <small class="slabe">úroveň ${n.uroven}</small><br><small>${esc(n.popis)}</small></p>`).join('')}</section>
    <section class="karta"><h3>❓ Ako sa hrá</h3>
      <p><small><b>Prieskum</b> okolia stanice prináša suroviny. Predaj ich obchodníkovi a kúp si lepšiu výbavu.</small></p>
      <p><small><b>Hody k20:</b> k20 + atribút + skill/10 + bonusy proti obtiažnosti. Prirodzená 20 vždy uspeje, 1 vždy zlyhá. Čiastočný úspech sa podarí, ale niečo stojí.</small></p>
      <p><small><b>Boj:</b> máš 2 akčné body. Brokovnica je silná zblízka, puška zďaleka. Kryt chráni pred streľbou, na blízko nepomáha.</small></p>
      <p><small><b>Životy</b> sa na stanici dopĺňajú samé. Porážka ťa nezabije, ale prídeš o časť vecí z batohu.</small></p></section>
    <section class="karta"><button class="vedlajsie" id="odhlasit">Odhlásiť sa</button></section>`;
  document.getElementById('odhlasit').onclick = odhlas;
}
