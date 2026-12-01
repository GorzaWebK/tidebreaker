// Your pirate's saved progress: doubloons, hats, record. Kept in this browser,
// and you can download an account code to carry it to another computer.
const KEY = 'tidebreaker.account.v1';
const SKEY = 'tidebreaker.settings.v1';

// Everything in the shop. `slot` is what it replaces on your pirate (a beard and a patch can
// be worn together). Prices are in doubloons; free things everyone starts with.
// A match pays about 300 doubloons on average (tools/payout-sim.mjs), so cheap things take
// about one match, the middle ones a few, and the best ones around 7 to 10.
export const SHOP = [
  { tab: 'hats', label: 'Hats', items: [
    { slot: 'hat', id: 'tricorn', name: 'Tricorn', price: 0 },
    { slot: 'hat', id: 'bandana', name: 'Bandana', price: 0 },
    { slot: 'hat', id: 'beanie', name: "Fisherman's beanie", price: 150 },
    { slot: 'hat', id: 'straw', name: 'Straw hat', price: 200 },
    { slot: 'hat', id: 'bicorne', name: 'Bicorne with plume', price: 600 },
    { slot: 'hat', id: 'tophat', name: 'Top hat', price: 800 },
    { slot: 'hat', id: 'captain', name: "Captain's hat", price: 1200 },
    { slot: 'hat', id: 'admiral', name: "Admiral's plume", price: 2000 },
  ] },
  { tab: 'outfits', label: 'Outfits', items: [
    { slot: 'outfit', id: 'stripes', name: 'Striped shirt', price: 0 },
    { slot: 'outfit', id: 'rags', name: 'Patched rags', price: 300 },
    { slot: 'outfit', id: 'sailor', name: "Sailor's top", price: 450 },
    { slot: 'outfit', id: 'vest', name: 'Leather vest', price: 750 },
    { slot: 'outfit', id: 'coat', name: "Captain's coat", price: 1500 },
    { slot: 'outfit', id: 'royal', name: "Admiral's jacket", price: 2500 },
  ] },
  { tab: 'faces', label: 'Beards & patches', items: [
    { slot: 'beard', id: 'none', name: 'Clean shaven', price: 0 },
    { slot: 'patch', id: 'none', name: 'Both eyes', price: 0 },
    { slot: 'beard', id: 'stubble', name: 'Stubble', price: 100 },
    { slot: 'beard', id: 'mustache', name: 'Curly moustache', price: 300 },
    { slot: 'beard', id: 'goatee', name: 'Goatee', price: 300 },
    { slot: 'patch', id: 'patch', name: 'Eyepatch', price: 300 },
    { slot: 'beard', id: 'bushy', name: 'Bushy beard', price: 700 },
    { slot: 'patch', id: 'monocle', name: 'Monocle', price: 800 },
    { slot: 'beard', id: 'red', name: 'Braided red beard', price: 1200 },
    { slot: 'beard', id: 'salt', name: "Old salt's beard", price: 1200 },
    { slot: 'patch', id: 'gold', name: 'Gold-trim eyepatch', price: 1500 },
  ] },
  { tab: 'pets', label: 'Shoulder pets', items: [
    { slot: 'pet', id: 'none', name: 'No pet', price: 0 },
    { slot: 'pet', id: 'parrot', name: 'Green parrot', price: 900 },
    { slot: 'pet', id: 'monkey', name: 'Monkey', price: 1200 },
    { slot: 'pet', id: 'bluebird', name: 'Blue parrot', price: 1500 },
    { slot: 'pet', id: 'macaw', name: 'Scarlet macaw', price: 2000 },
    { slot: 'pet', id: 'goldmonkey', name: 'Golden monkey', price: 3000 },
  ] },
  { tab: 'skins', label: 'Gun skins', items: [
    { slot: 'skin', id: 'classic', name: 'Classic', price: 0 },
    { slot: 'skin', id: 'ebony', name: 'Ebony & silver', price: 500 },
    { slot: 'skin', id: 'bone', name: 'Bone', price: 700 },
    { slot: 'skin', id: 'seaglass', name: 'Sea glass', price: 900 },
    { slot: 'skin', id: 'ruby', name: 'Ruby', price: 1200 },
    { slot: 'skin', id: 'kraken', name: 'Kraken ink', price: 1600 },
    { slot: 'skin', id: 'gold', name: 'Solid gold', price: 3000 },
  ] },
  { tab: 'trails', label: 'Trails', items: [
    { slot: 'trail', id: 'none', name: 'No trail', price: 0 },
    { slot: 'trail', id: 'spray', name: 'Sea spray', price: 400 },
    { slot: 'trail', id: 'embers', name: 'Embers', price: 700 },
    { slot: 'trail', id: 'ghost', name: 'Ghostly green', price: 1100 },
    { slot: 'trail', id: 'gold', name: 'Gold dust', price: 1500 },
    { slot: 'trail', id: 'ink', name: 'Kraken ink', price: 1800 },
    { slot: 'trail', id: 'rainbow', name: 'Rainbow', price: 2500 },
  ] },
  { tab: 'emotes', label: 'Emotes', items: [
    { slot: 'emote', id: 'wave', name: 'Wave', price: 0 },
    { slot: 'emote', id: 'salute', name: 'Salute', price: 300 },
    { slot: 'emote', id: 'point', name: 'Point and jeer', price: 400 },
    { slot: 'emote', id: 'laugh', name: 'Belly laugh', price: 500 },
    { slot: 'emote', id: 'jig', name: 'Hornpipe jig', price: 900 },
    { slot: 'emote', id: 'bow', name: 'Sweeping bow', price: 1200 },
  ] },
];
export const SLOTS = ['hat', 'outfit', 'beard', 'patch', 'pet', 'skin', 'trail', 'emote'];
export const DEFAULTS = { hat: 'tricorn', outfit: 'stripes', beard: 'none', patch: 'none', pet: 'none', skin: 'classic', trail: 'none', emote: 'wave' };
// hats were saved by plain id before the other sections existed; everything else is "slot:id"
export const itemKey = it => it.slot === 'hat' ? it.id : `${it.slot}:${it.id}`;
export const PRICES_FINAL = true;
export const owns = (a, it) => it.price === 0 || a.owned.includes(itemKey(it));
export const wearing = (a, it) => (a[it.slot] || DEFAULTS[it.slot]) === it.id;
export const cosmeticsOf = a => Object.fromEntries(SLOTS.map(k => [k, a[k] || DEFAULTS[k]]));

function fresh() {
  return { name: '', doubloons: 0, owned: ['tricorn', 'bandana'], ...DEFAULTS, stats: { matches: 0, wins: 0, knockouts: 0, planks: 0, kegs: 0 } };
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

const DEFAULT_SETTINGS = { sens: 1, fov: 78, vol: 0.8, music: 0.35, invert: false, guide: true, colorblind: false, shake: true, quality: 'medium', bright: 0.85 };
export function loadSettings() {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; } catch (e) { return { ...DEFAULT_SETTINGS }; }
}
export function saveSettings(s) { try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch (e) { /* ignore */ } }

// silly made-up pirate names for the name box
const A = ['Salty', 'Barnacle', 'Captain', 'Old', 'Mad', 'Lucky', 'Bilge', 'Scurvy', 'Jolly', 'Rusty', 'Stormy', 'Soggy'];
const B = ['Beard', 'Bones', 'Gull', 'Plank', 'Kraken', 'Biscuit', 'Anchor', 'Squid', 'Doubloon', 'Parrot', 'Kipper', 'Cutlass'];
export function randomName() { return `${A[(Math.random() * A.length) | 0]} ${B[(Math.random() * B.length) | 0]}`; }
