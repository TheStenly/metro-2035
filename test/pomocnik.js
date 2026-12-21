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
// Platné voľby tvorby postavy (prvé možnosti, 20 bodov rozdelených po 3 + 2).
function volby(uprav = {}) {
  const prveRoky = Object.fromEntries(data.tvorba.prveRoky.map(u => [u.id, u.moznosti[0].id]));
  const atributy = { sila: 3, obratnost: 3, vydrz: 3, inteligencia: 3, vnimanie: 3, charizma: 3, vola: 2 };
  return { meno: 'Tester', portret: {}, zivot: data.tvorba.zivoty[0].id, prveRoky, povolanie: 'vojak', atributy, ...uprav };
}
function novaPostava(uprav = {}) {
  const id = Number(db.prepare('INSERT INTO hraci (meno, heslo_hash, vytvorene) VALUES (?, ?, ?)').run(`t${++n}_${Date.now()}`, 'x', Date.now()).lastInsertRowid);
  const r = postava.vytvor(id, volby(uprav));
  if (r.chyba) throw new Error(r.chyba);
  return postava.nacitaj(id);
}
module.exports = { db, data, postava, volby, novaPostava, nastavHodinu };
