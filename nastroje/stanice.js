// Prehľad správy staníc pre správcu hry: npm run stanice
// Prepočíta každú stanicu k dnešku a vypíše vodcu, formu vlády, zásoby, spokojnosť a otvorené udalosti.
const db = require('../server/db');
const data = require('../server/data');
const sprava = require('../server/logika/sprava');

for (const s of data.stanice) {
  const st = sprava.aktualizuj(s.id) || sprava.nacitajRiadok(s.id);
  const vodca = sprava.vodcaStanice(s.id);
  const meno = vodca.startsWith('npc:') ? data.npcPodlaId[vodca.slice(4)].meno : db.prepare('SELECT meno FROM postavy WHERE hrac_id = ?').get(Number(vodca.slice(5)))?.meno;
  const z = st.zasoby;
  console.log(`\n${s.nazov} – ${data.sprava.formyPodlaId[st.forma].nazov}, vedie ${meno}`);
  console.log(`  obyvatelia ${st.obyvatelia}, pokladnica ${st.rozpocet} 💰, jedlo ${Math.round(z.jedlo)}, voda ${Math.round(z.voda)}, energia ${Math.round(z.energia)}`);
  console.log(`  spokojnosť ${Math.round(st.hodnoty.spokojnost)}, dôvera ${Math.round(st.hodnoty.dovera)}, bezpečnosť ${Math.round(st.hodnoty.bezpecnost)}`);
  for (const u of db.prepare("SELECT udalost FROM sprava_udalosti WHERE stanica = ? AND stav = 'otvorena'").all(s.id)) console.log(`  ❗ ${data.sprava.udalostiPodlaId[u.udalost].nazov}`);
}
