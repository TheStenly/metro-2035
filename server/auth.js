// Prihlasovanie: heslá sa ukladajú len ako hash (bcrypt), prehliadač posiela token v hlavičke Authorization.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('./db');

function novyToken(hracId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO relacie (token, hrac_id, vytvorene) VALUES (?, ?, ?)').run(token, hracId, Date.now());
  return token;
}
function vyzadujPrihlasenie(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  const r = token && db.prepare('SELECT hrac_id FROM relacie WHERE token = ?').get(token);
  if (!r) return res.status(401).json({ chyba: 'Prihlás sa.' });
  req.hracId = r.hrac_id;
  req.token = token;
  next();
}
module.exports = { novyToken, vyzadujPrihlasenie, bcrypt };
