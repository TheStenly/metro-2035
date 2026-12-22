// Spoločné pre testy: dočasná databáza a rýchle vytvorenie postavy.
const os = require('os'), path = require('path'), fs = require('fs');
const subor = path.join(os.tmpdir(), `metro2035-test-${process.pid}-${Date.now()}.db`);
process.env.DB_SUBOR = subor;
process.on('exit', () => { for (const k of ['', '-wal', '-shm']) fs.rmSync(subor + k, { force: true }); });

const db = require('../server/db');
const data = require('../server/data');

// Herné hodiny v testoch: pripneme ich na najbližší herný utorok 14:00 (NPC sú v práci na staniciach),
// aby výsledky nezáviseli od toho, kedy sa testy spúšťajú. Iný čas sa dá skúsiť cez nastavHodinu().
const cas = require('../server/logika/cas');
function nastavHodinu(hodina, denTyzdna = 2) {
  process.env.METRO_POSUN_MS = '0';
  const krok = cas.svetMinut(1);
  let t = Date.now() + krok;
  for (let i = 0; i < 8 * 1440; i++, t += krok) {
    const h = cas.hodiny(t);
    if (h.denTyzdna === denTyzdna && h.minutaDna === hodina * 60) break;
  }
  process.env.METRO_POSUN_MS = String(t - Date.now() + 1);
}
nastavHodinu(14);
const postava = require('../server/logika/postava');

let n = 0;
// Platné voľby tvorby postavy: vek 50 (všetky kroky), v každom kroku prvá možnosť, štart na Anděli (civil).
// uprav: { vek, kroky: { krok: možnosť }, stanica: 'mustek' (vyberie možnosť roku 2035 s touto stanicou), meno, vzhlad }
function volby(uprav = {}) {
  const { stanica = 'andel', kroky = {}, ...ine } = uprav;
  const vek = ine.vek || '50';
  const k = Object.fromEntries(data.tvorba.kroky.map(x => [x.id, x.moznosti[0].id]));
  const start = data.tvorba.kroky.find(x => x.typ === 'start');
  k[start.id] = (start.moznosti.find(m => m.stanica === stanica) || start.moznosti[0]).id;
  return { meno: 'Tester', vzhlad: {}, vek, kroky: { ...k, ...kroky }, ...ine };
}
function novaPostava(uprav = {}) {
  const id = Number(db.prepare('INSERT INTO hraci (meno, heslo_hash, vytvorene) VALUES (?, ?, ?)').run(`t${++n}_${Date.now()}`, 'x', Date.now()).lastInsertRowid);
  const r = postava.vytvor(id, volby(uprav));
  if (r.chyba) throw new Error(r.chyba);
  return postava.nacitaj(id);
}
module.exports = { db, data, postava, volby, novaPostava, nastavHodinu };
