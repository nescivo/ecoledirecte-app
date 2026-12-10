// Tests des règles du proxy (node --test).
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkOrigin, checkRoute, rateLimiter } from '../server/guard.mjs';

const q = (s) => new URLSearchParams(s);
const headers = (h) => (name) => h[name];

test('chemins utilisés par l’application : autorisés', () => {
  for (const [path, query] of [
    ['login.awp', ''],
    ['connexion/doubleauth.awp', 'verbe=get'],
    ['connexion/doubleauth.awp', 'verbe=post'],
    ['eleves/1234/notes.awp', 'verbe=get'],
    ['E/1234/emploidutemps.awp', 'verbe=get'],
    ['Eleves/1234/cahierdetexte.awp', 'verbe=put'],
    ['Eleves/1234/cahierdetexte/2026-12-10.awp', 'verbe=get'],
    ['familles/9/messages.awp', 'verbe=get&typeRecuperation=received&orderBy=date&order=desc&page=0&itemsPerPage=50&onlyRead=&query=&idClasseur=0'],
    ['eleves/11/messages/31.awp', 'verbe=get&mode=destinataire'],
    ['telechargement.awp', 'verbe=get&fichierId=12&leTypeDeFichier=PIECE_JOINTE&anneeMessages=2026-2027'],
    ['cloud/E/11.awp', 'verbe=get&idfolder=%5CDEMO%5CE'],
  ]) {
    assert.equal(checkRoute(path, q(query)), null, `${path}?${query}`);
  }
});

test('autres chemins, verbes ou paramètres : refusés', () => {
  assert.equal(checkRoute('eleves/1234/messages.awp', q('verbe=post')), 'Action non autorisée');
  assert.equal(checkRoute('Eleves/1234/cahierdetexte.awp', q('verbe=delete')), 'Action non autorisée');
  assert.equal(checkRoute('eleves/1234/notes.awp', q('verbe=put')), 'Action non autorisée');
  assert.equal(checkRoute('admin/users.awp', q('verbe=get')), 'Chemin non autorisé');
  assert.equal(checkRoute('eleves/../admin.awp', q('verbe=get')), 'Chemin non autorisé');
  assert.equal(checkRoute('eleves/abc/notes.awp', q('verbe=get')), 'Chemin non autorisé');
  assert.equal(checkRoute('eleves/1/notes.awp', q('verbe=get&redirect=https://x')), 'Paramètre non autorisé');
});

test('origine : seule l’application elle-même', () => {
  const self = 'https://mon-ecole.pages.dev';
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', 'sec-fetch-site': 'same-origin', origin: self }), self), null);
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', 'sec-fetch-site': 'same-origin' }), self), null);
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', origin: self }), self), null);
  assert.equal(checkOrigin(headers({ 'sec-fetch-site': 'same-origin' }), self), 'Requête refusée');
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), self), 'Origine refusée');
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', origin: 'https://evil.example' }), self), 'Origine refusée');
  assert.equal(checkOrigin(headers({ 'x-mon-ecole': '1', 'sec-fetch-site': 'cross-site', origin: 'https://ok.example' }), self, 'https://ok.example'), null);
});

test('limite de débit : connexion plus stricte', () => {
  const limited = rateLimiter({ perMinute: 5, loginPerMinute: 2 });
  assert.equal(limited('1.2.3.4', true), false);
  assert.equal(limited('1.2.3.4', true), false);
  assert.equal(limited('1.2.3.4', true), true);
  assert.equal(limited('5.6.7.8', true), false, 'une autre adresse a son propre compteur');
  for (let i = 0; i < 5; i++) assert.equal(limited('1.2.3.4', false), false);
  assert.equal(limited('1.2.3.4', false), true);
});
