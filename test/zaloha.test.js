// Záloha databázy: server uloží databázu na (falošný) GitHub a po zmazaní disku ju pri štarte obnoví – účet ostane.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// Falošné GitHub Contents API: jeden súbor v pamäti, kontroluje sha pri prepise.
function falosnyGithub() {
  let subor = null, verzia = 0;
  const server = http.createServer((req, res) => {
    let telo = '';
    req.on('data', c => { telo += c; });
    req.on('end', () => {
      if (req.headers.authorization !== 'Bearer tajne') { res.writeHead(401); return res.end('{}'); }
      if (req.method === 'GET') {
        if (!subor) { res.writeHead(404); return res.end('{}'); }
        if ((req.headers.accept || '').includes('raw')) { res.writeHead(200); return res.end(subor.obsah); }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ sha: subor.sha }));
      }
      if (req.method === 'PUT') {
        const b = JSON.parse(telo);
        if (subor && b.sha !== subor.sha) { res.writeHead(409); return res.end('{}'); }
        subor = { obsah: Buffer.from(b.content, 'base64'), sha: `v${++verzia}` };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ content: { sha: subor.sha } }));
      }
      res.writeHead(405); res.end();
    });
  });
  return { server, ulozene: () => verzia };
}

function spustiHru(env) {
  const p = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  p.stdout.on('data', d => { log += d; });
  p.stderr.on('data', d => { log += d; });
  const caka = (text, ms = 15000) => new Promise((ok, zle) => {
    const t0 = Date.now();
    const i = setInterval(() => { if (log.includes(text)) { clearInterval(i); ok(); } else if (Date.now() - t0 > ms) { clearInterval(i); zle(new Error(`Nečakal som: ${text}\n${log}`)); } }, 50);
  });
  const koniec = new Promise(ok => p.on('exit', ok));
  return { p, caka, koniec, log: () => log };
}

test('záloha: účet prežije zmazanie disku (uloženie pri vypnutí + obnova pri štarte)', async () => {
  const gh = falosnyGithub();
  await new Promise(ok => gh.server.listen(0, ok));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'metro-zaloha-'));
  const env = { DB_SUBOR: path.join(dir, 'hra.db'), PORT: '3471', METRO_BEZ_UDRZBY: '1',
    ZALOHA_GITHUB_TOKEN: 'tajne', ZALOHA_GITHUB_REPO: 'ja/zaloha', ZALOHA_API: `http://127.0.0.1:${gh.server.address().port}` };
  try {
    // 1. Prvý štart: záloha ešte nie je, vytvoríme účet a vypneme server (SIGTERM ako pri uspatí na Render).
    let h = spustiHru(env);
    await h.caka('Server beží');
    const r = await fetch('http://127.0.0.1:3471/api/registracia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ meno: 'Zaloha1', heslo: 'heslo123' }) });
    assert.ok(r.ok, await r.text());
    h.p.kill('SIGTERM');
    await h.koniec;
    assert.match(h.log(), /Záloha: uložená \(vypnutie/);
    assert.ok(gh.ulozene() >= 1);

    // 2. Disk sa zmaže (nové nasadenie) → pri štarte sa databáza obnoví a prihlásenie funguje.
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
    h = spustiHru(env);
    await h.caka('Server beží');
    assert.match(h.log(), /obnovená databáza/);
    const r2 = await fetch('http://127.0.0.1:3471/api/prihlasenie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ meno: 'Zaloha1', heslo: 'heslo123' }) });
    assert.ok(r2.ok, await r2.text());
    const pred = gh.ulozene();
    h.p.kill('SIGTERM');
    await h.koniec;
    assert.ok(gh.ulozene() >= pred);

    // 3. Zlý token: obnova zlyhá → ukladanie sa vypne (prázdna databáza neprepíše zálohu).
    for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
    const pocet = gh.ulozene();
    h = spustiHru({ ...env, ZALOHA_GITHUB_TOKEN: 'zly' });
    await h.caka('Server beží');
    assert.match(h.log(), /OBNOVA ZLYHALA/);
    h.p.kill('SIGTERM');
    await h.koniec;
    assert.equal(gh.ulozene(), pocet, 'nič sa neprepísalo');
  } finally {
    gh.server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
