// Záloha databázy do súkromného GitHub repozitára – aby sa účty a postavy nestratili na hostingu,
// ktorý pri uspatí alebo novom nasadení zmaže disk (napr. bezplatný Render).
//
// Zapína sa premennými prostredia (bez nich nerobí nič – lokálne hranie sa nemení):
//   ZALOHA_GITHUB_TOKEN  – token z GitHubu s právom zapisovať obsah (Contents: Read and write) do repozitára nižšie
//   ZALOHA_GITHUB_REPO   – kam sa ukladá, napr. "TheStenly/metro-2035-zaloha" (súkromný repozitár!)
//   ZALOHA_SUBOR         – názov súboru v repozitári (predvolene "hra.db.gz")
//   ZALOHA_MINUT         – ako často sa ukladá, ak sa niečo zmenilo (predvolene 3 skutočné minúty)
//
// Ako to funguje:
//   - pri štarte servera: ak databáza na disku ešte nie je, stiahne sa posledná záloha (obnov),
//   - za behu: každých pár minút sa urobí kópia databázy (VACUUM INTO), zabalí sa (gzip) a ak sa zmenila,
//     nahrá sa na GitHub ako nová verzia súboru (história verzií = staršie zálohy, dajú sa obnoviť),
//   - pri vypnutí (Render pošle SIGTERM pred uspatím aj pred novým nasadením) sa uloží ešte raz.

const fs = require('fs');
const path = require('path');
const os = require('os');
const zlib = require('zlib');
const crypto = require('crypto');

const TOKEN = process.env.ZALOHA_GITHUB_TOKEN;
const REPO = process.env.ZALOHA_GITHUB_REPO;
const SUBOR = process.env.ZALOHA_SUBOR || 'hra.db.gz';
const MINUT = Number(process.env.ZALOHA_MINUT) || 3;
const zapnuta = () => !!(TOKEN && REPO) && !zablokovana;
const cestaDb = () => process.env.DB_SUBOR || path.join(__dirname, '..', 'hra.db');
const API = process.env.ZALOHA_API || 'https://api.github.com';   // iná adresa len na testy
const URL = () => `${API}/repos/${REPO}/contents/${encodeURIComponent(SUBOR)}`;
const hlavicky = (extra = {}) => ({ Authorization: `Bearer ${TOKEN}`, 'User-Agent': 'prazske-metro-2035', 'X-GitHub-Api-Version': '2022-11-28', ...extra });

let sha = null;          // verzia súboru na GitHube (treba ju poslať pri prepise)
let posledny = null;     // odtlačok poslednej nahratej zálohy – rovnaké dáta sa znova nenahrávajú
let prebieha = null;
let zablokovana = false;   // obnova zlyhala → neukladať, aby prázdna databáza neprepísala dobrú zálohu

// Pri štarte: stiahne zálohu, ak databáza na disku chýba. Zlyhanie siete nezastaví server, len to vypíše.
async function obnov() {
  if (!zapnuta()) return console.log('Záloha: vypnutá (chýba ZALOHA_GITHUB_TOKEN / ZALOHA_GITHUB_REPO).');
  try { await stiahni(); } catch (e) {
    // Bez obnovy by sa hralo na prázdnej databáze a tá by potom prepísala dobrú zálohu – ukladanie radšej vypneme.
    zablokovana = true;
    console.error(`${e.message}\nZáloha: OBNOVA ZLYHALA – ukladanie je vypnuté, kým server nereštartuješ. Skontroluj token a názov repozitára.`);
  }
}
async function stiahni() {
  const r = await fetch(URL(), { headers: hlavicky({ Accept: 'application/vnd.github.object+json' }) });
  if (r.status === 404) return console.log(`Záloha: v ${REPO} ešte nie je – začína sa s novou databázou.`);
  if (!r.ok) throw new Error(`Záloha: GitHub odpovedal ${r.status} ${await r.text()}`);
  const info = await r.json();
  sha = info.sha;
  if (fs.existsSync(cestaDb())) return console.log('Záloha: databáza na disku už je, nesťahujem.');
  // Obsah cez "raw" (funguje aj pre súbory nad 1 MB).
  const raw = await fetch(URL(), { headers: hlavicky({ Accept: 'application/vnd.github.raw+json' }) });
  if (!raw.ok) throw new Error(`Záloha: sťahovanie zlyhalo (${raw.status}).`);
  const gz = Buffer.from(await raw.arrayBuffer());
  fs.writeFileSync(cestaDb(), zlib.gunzipSync(gz));
  posledny = crypto.createHash('sha256').update(gz).digest('hex');
  console.log(`Záloha: obnovená databáza z ${REPO} (${Math.round(gz.length / 1024)} kB).`);
}

// Uloží zálohu, ak sa dáta zmenili. Naraz beží najviac jedna.
function uloz(db, dovod = 'priebežná') {
  if (!zapnuta()) return Promise.resolve(false);
  if (prebieha) return prebieha;
  prebieha = (async () => {
    const kopia = path.join(os.tmpdir(), `metro-zaloha-${process.pid}.db`);
    try {
      fs.rmSync(kopia, { force: true });
      db.exec(`VACUUM INTO '${kopia.replace(/'/g, "''")}'`);   // ucelená kópia aj počas hry
      const gz = zlib.gzipSync(fs.readFileSync(kopia), { level: 9 });
      const odtlacok = crypto.createHash('sha256').update(gz).digest('hex');
      if (odtlacok === posledny) return false;
      const telo = { message: `Záloha hry (${dovod}) ${new Date().toISOString()}`, content: gz.toString('base64'), ...(sha ? { sha } : {}) };
      let r = await fetch(URL(), { method: 'PUT', headers: hlavicky({ 'Content-Type': 'application/json' }), body: JSON.stringify(telo) });
      if (r.status === 409 || r.status === 422) {
        // Neaktuálna verzia (napr. po reštarte): zistíme aktuálnu a skúsime znova.
        const info = await fetch(URL(), { headers: hlavicky({ Accept: 'application/vnd.github.object+json' }) });
        if (info.ok) { telo.sha = (await info.json()).sha; r = await fetch(URL(), { method: 'PUT', headers: hlavicky({ 'Content-Type': 'application/json' }), body: JSON.stringify(telo) }); }
      }
      if (!r.ok) throw new Error(`GitHub odpovedal ${r.status} ${(await r.text()).slice(0, 200)}`);
      sha = (await r.json()).content.sha;
      posledny = odtlacok;
      console.log(`Záloha: uložená (${dovod}, ${Math.round(gz.length / 1024)} kB).`);
      return true;
    } catch (e) {
      console.error('Záloha: uloženie zlyhalo –', e.message);
      return false;
    } finally {
      fs.rmSync(kopia, { force: true });
      prebieha = null;
    }
  })();
  return prebieha;
}

// Dôležitá zmena (napr. nový účet): uloží sa o 15 sekúnd (viac zmien naraz = jedna záloha).
let odklad = null;
function coskoro(db) {
  if (!zapnuta() || odklad) return;
  odklad = setTimeout(() => { odklad = null; uloz(db, 'nový účet'); }, 15000);
  odklad.unref();
}

// Pravidelné ukladanie + uloženie pri vypnutí servera.
function naplanuj(db) {
  if (!zapnuta()) return;
  setInterval(() => uloz(db), MINUT * 60 * 1000).unref();
  let konci = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, async () => {
    if (konci) return;
    konci = true;
    console.log(`Záloha: server sa vypína (${signal}), ukladám…`);
    await Promise.race([uloz(db, 'vypnutie'), new Promise(r => setTimeout(r, 20000))]);
    process.exit(0);
  });
  console.log(`Záloha: zapnutá → ${REPO}/${SUBOR}, každé ${MINUT} min a pri vypnutí.`);
}

module.exports = { obnov, uloz, coskoro, naplanuj, zapnuta };
