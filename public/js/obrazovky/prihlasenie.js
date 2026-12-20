import { obsah, hlaska } from '../ui.js';
import { api, ulozToken } from '../api.js';

export function zobrazPrihlasenie(obnov) {
  let registracia = false;
  const kresli = () => {
    obsah().innerHTML = `
      <div class="uvod">
        <h1>Pražské metro <span>2035</span></h1>
        <p class="uvod-text">Dvadsaťdva rokov po vojne. Nad hlavou mŕtve mesto, pod ním posledné svetlá ľudí.</p>
        <form class="karta prihlasenie-form">
          <div class="prepinac"><button type="button" data-r="0" class="${registracia ? '' : 'aktivna'}">Prihlásenie</button><button type="button" data-r="1" class="${registracia ? 'aktivna' : ''}">Nový účet</button></div>
          <label>Meno účtu<input name="meno" autocomplete="username" required minlength="3" maxlength="20"></label>
          <label>Heslo<input name="heslo" type="password" autocomplete="${registracia ? 'new-password' : 'current-password'}" required minlength="6"></label>
          <button class="hlavne">${registracia ? 'Vytvoriť účet' : 'Zostúpiť do metra'}</button>
        </form>
      </div>`;
    obsah().querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { registracia = b.dataset.r === '1'; kresli(); }; });
    obsah().querySelector('form').onsubmit = async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      try {
        const r = await api('POST', registracia ? '/registracia' : '/prihlasenie', { meno: f.get('meno'), heslo: f.get('heslo') });
        ulozToken(r.token);
        obnov();
      } catch (err) { hlaska(err.message, true); }
    };
  };
  kresli();
}
