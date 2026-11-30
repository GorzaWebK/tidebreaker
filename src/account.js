// Your pirate's saved progress: doubloons, hats, record. Kept in this browser,
// and you can download an account code to carry it to another computer.
const KEY = 'tidebreaker.account.v1';
const SKEY = 'tidebreaker.settings.v1';

export const HAT_SHOP = [
  { id: 'tricorn', name: 'Tricorn', price: 0 },
  { id: 'bandana', name: 'Bandana', price: 0 },
  { id: 'bicorne', name: 'Bicorne with plume', price: 300 },
  { id: 'captain', name: "Captain's hat", price: 500 },
  { id: 'straw', name: 'Straw hat', price: 150 },
  { id: 'beanie', name: "Fisherman's beanie", price: 120 },
  { id: 'tophat', name: 'Top hat', price: 400 },
  { id: 'admiral', name: "Admiral's plume", price: 900 },
];
// Prices aren't final yet, so for now every hat is free to try.
export const PRICES_FINAL = false;

function fresh() {
  return { name: '', doubloons: 0, owned: ['tricorn', 'bandana'], hat: 'tricorn', stats: { matches: 0, wins: 0, knockouts: 0, planks: 0, kegs: 0 } };
}

export function loadAccount() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY));
    if (a && a.stats) return { ...fresh(), ...a, stats: { ...fresh().stats, ...a.stats } };
  } catch (e) { /* private window or blocked storage */ }
  return fresh();
}
export function saveAccount(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); } catch (e) { /* ignore */ } }

// a short checksum so a mistyped code is caught
function sum(s) { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return (h % 1679616).toString(36).toUpperCase().padStart(4, '0'); }
export function accountCode(a) {
  const body = btoa(unescape(encodeURIComponent(JSON.stringify({ v: 1, ...a }))));
  return `TIDE-${sum(body)}-${body}`;
}
export function readCode(code) {
  const m = /^TIDE-([0-9A-Z]{4})-(.+)$/.exec(code.trim());
  if (!m || sum(m[2]) !== m[1]) return null;
  try { const a = JSON.parse(decodeURIComponent(escape(atob(m[2])))); return { ...fresh(), ...a, stats: { ...fresh().stats, ...a.stats } }; } catch (e) { return null; }
}
export function downloadCode(a) {
  const blob = new Blob([`Tidebreaker account code\n\n${accountCode(a)}\n\nKeep this file safe. Paste the code into Account > Load to get your progress back.\n`], { type: 'text/plain' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = `tidebreaker-${(a.name || 'pirate').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.txt`;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const DEFAULT_SETTINGS = { sens: 1, fov: 78, vol: 0.8, music: 0.35, invert: false, guide: true, colorblind: false, shake: true, quality: 'medium' };
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

// silly made-up pirate names for the name box
const A = ['Salty', 'Barnacle', 'Captain', 'Old', 'Mad', 'Lucky', 'Bilge', 'Scurvy', 'Jolly', 'Rusty', 'Stormy', 'Soggy'];
const B = ['Beard', 'Bones', 'Gull', 'Plank', 'Kraken', 'Biscuit', 'Anchor', 'Squid', 'Doubloon', 'Parrot', 'Kipper', 'Cutlass'];
export function randomName() { return `${A[(Math.random() * A.length) | 0]} ${B[(Math.random() * B.length) | 0]}`; }
