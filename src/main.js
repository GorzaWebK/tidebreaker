// Tidebreaker: menus, the game loop, controls, camera and HUD.
import './style.css';
import * as THREE from 'three';
import * as C from './config.js';
import { Match } from './sim.js';
import { BotDirector } from './bot.js';
import { createScene } from './render/scene.js';
import { ShipView } from './render/shipview.js';
import { PiratesView, KegsView, buildPirate } from './render/piratesview.js';
import { makePet, applyGunSkin } from './render/cosmetics.js';
import { Fx } from './render/fx.js';
import * as CH from './challenges.js';
import { RopesView } from './render/ropes.js';
import { TRAIL_COLORS, EMOTE_WORDS, EMOTE_TIME, poseEmote } from './render/flair.js';
import { Lanterns, Sharks, Kraken, ShipAnimals } from './render/sealife.js';
import * as I from './render/items.js';
import { makeHat } from './render/hats.js';
import { Audio } from './audio.js';
import * as A from './account.js';
import { HostSession, ClientSession } from './net/session.js';
import { Tutorial } from './tutorial.js';
import { rooms } from './net/rooms.js';
import { cleanRoomCode } from './net/transport.js';

const $ = id => document.getElementById(id);
const P = new URLSearchParams(location.search);
let settings = A.loadSettings();
let account = A.loadAccount();
if (!account.name) { account.name = A.randomName(); A.saveAccount(account); }
const audio = new Audio();
audio.vol = settings.vol; audio.musicVol = settings.music;

// ---------------- painted wood for all the boards ----------------
function wood(base, dark, seed) {
  const c = document.createElement('canvas'); c.width = 440; c.height = 124;
  const x = c.getContext('2d'); let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  x.fillStyle = base; x.fillRect(0, 0, 440, 124);
  for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(${dark},${0.05 + r() * 0.16})`; x.lineWidth = 0.6 + r() * 1.8; x.beginPath(); let y = r() * 124; x.moveTo(0, y); for (let px = 0; px <= 440; px += 20) { y += (r() - 0.5) * 2.2; x.lineTo(px, y); } x.stroke(); }
  for (let k = 0; k < 2; k++) { const kx = 60 + r() * 320, ky = 20 + r() * 84; for (let ring = 9; ring > 1; ring -= 2) { x.strokeStyle = `rgba(${dark},.25)`; x.lineWidth = 1.2; x.beginPath(); x.ellipse(kx, ky, ring * 2.2, ring * 0.9, 0, 0, 7); x.stroke(); } }
  return `url(${c.toDataURL()})`;
}
const rootStyle = document.documentElement.style;
rootStyle.setProperty('--wood', wood('#b0814f', '60,32,12', 11));
rootStyle.setProperty('--wood-dark', wood('#5a3920', '25,12,4', 29));
rootStyle.setProperty('--red', wood('#a8352a', '50,10,6', 47));

// ---------------- the 3D world (one renderer for menus and games) ----------------
const W = createScene(settings.quality);
W.setBrightness(settings.bright);
$('game').appendChild(W.renderer.domElement);
W.scene.add(W.camera);
let menuWorld = null;   // ships bobbing behind the menus
let game = null;

const colorsFor = () => settings.colorblind ? C.SHIP_COLORS_CB : C.SHIP_COLORS;

function buildMenuWorld() {
  const root = new THREE.Group(); W.scene.add(root);
  const m = new Match({ ships: 2, spectate: true, countdown: 1e9 });
  const views = m.ships.map(s => new ShipView(root, s, colorsFor()[s.id]));
  const avatar = new PiratesView(root, { pirates: [Object.assign(m.pirates[0], { name: account.name, cosmetics: A.cosmeticsOf(account) })] }, colorsFor());
  const p = m.pirates[0];
  p.alive = true; p.pos.set(-3.9, (C.DECK_J + 1) * C.CELL, 0.3); p.yaw = -2.95;
  menuWorld = { root, m, views, avatar };
}
function dropMenuWorld() { if (!menuWorld) return; W.scene.remove(menuWorld.root); menuWorld = null; }

// ---------------- screens ----------------
const screens = ['home', 'setup', 'soon', 'lobby', 'shop', 'account', 'how', 'settings', 'loading', 'hud', 'pause', 'results'];
let current = 'home', returnTo = 'home';
function show(name) {
  for (const s of screens) $(s).classList.toggle('hidden', s !== name && !(name === 'pause' && s === 'hud'));
  if (name !== 'how' && name !== 'settings') returnTo = name;
  current = name;
  if (name === 'home') refreshHome();
  if (name === 'shop') openShop(); else closeShop();
  if (name === 'account') refreshAccount();
  if (name === 'settings') refreshSettings();
}
// today's three challenges and this week's one, on a board on the home screen
function renderChallenges() {
  const L = CH.list(account);
  const midnight = new Date(); midnight.setHours(24, 0, 0, 0);
  const hrs = Math.max(1, Math.ceil((midnight - Date.now()) / 3600000));
  $('chalBoard').innerHTML = `<h4>Challenges <small>new ones in ${hrs}h</small></h4>` + L.map(c => `
    <div class="ch${c.done ? ' done' : ''}${c.weekly ? ' wk' : ''}">
      <div class="t">${c.weekly ? '<b>Weekly:</b> ' : ''}${c.text}</div>
      <div class="bar"><i style="width:${Math.round(c.prog / c.goal * 100)}%"></i></div>
      <div class="n">${c.done ? 'Done!' : `${c.prog} / ${c.goal}`} <span class="pay">+${c.weekly ? CH.WEEKLY_PAY : CH.DAILY_PAY}</span></div>
    </div>`).join('');
}
function refreshHome() {
  $('coinCount').textContent = account.doubloons.toLocaleString();
  $('meName').textContent = `${account.name} · Lv ${CH.levelOf(account.xp || 0).level}`;
  const st = account.stats;
  renderChallenges();
  $('recordNote').innerHTML = st.matches ? `${st.wins} <b>wins</b><br>${st.knockouts} knocked out<br>${st.planks} planks nailed` : account.tutorialDone ? `No battles yet.<br><b>Set sail!</b>` : `New here?<br><button class="linkish" data-go="tutorial">Try the tutorial</button>`;
  if (menuWorld && menuWorld.avatar) {
    W.scene.remove(menuWorld.root);
    buildMenuWorld();
  }
}

let setupMode = 'make';
const setup = { ships: 2, difficulty: 'normal', vis: 'private', bots: 'on', mode: 'classic', teams: 'off' };
function segs(id, key) {
  const el = $(id);
  const paint = () => el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(setup[key])));
  el.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    setup[key] = key === 'ships' ? Number(b.dataset.v) : b.dataset.v;
    // mega ships only come in 2 or 4
    if (key === 'mode' && setup.mode === 'mega' && setup.ships === 6) setup.ships = 4;
    if (key === 'ships' && setup.ships === 6 && setup.mode === 'mega') setup.mode = 'classic';
    repaintSetup(); audio.click();
  });
  el.paint = paint;
  paint();
}
function repaintSetup() { for (const id of ['shipSeg', 'diffSeg', 'visSeg', 'botsSeg', 'modeSeg', 'teamsSeg']) $(id).paint?.(); shipHint(); }
// what the chosen mode and teams mean, in a line
function modeLine(ships, mode, teams) {
  const L = C.layoutFor(ships, mode), t = teams && ships >= 4;
  const side = t ? `two fleets of ${ships / 2} ships` : 'every ship for itself';
  const goal = mode === 'deathmatch' ? `First ${t ? 'fleet' : 'crew'} to ${Math.round(C.DM_TARGET[ships] * (t ? 1.5 : 1))} knockouts wins; ships can't sink.` : `Last ${t ? 'fleet' : 'ship'} afloat wins.`;
  return `${ships} ${mode === 'mega' ? 'mega ' : ''}ships in a ring, ${side}. ${L.crew} pirates and ${L.cannons} cannon${L.cannons > 1 ? 's' : ''} on each. ${goal}`;
}
function shipHint() {
  $('shipHint').textContent = modeLine(setup.ships, setup.mode, setup.teams === 'on');
  $('teamsRow').classList.toggle('disabled', setup.ships === 2);
  $('teamsSeg').querySelectorAll('button').forEach(b => { b.disabled = setup.ships === 2 && b.dataset.v === 'on'; });
  if (setup.ships === 2 && setup.teams === 'on') { setup.teams = 'off'; $('teamsSeg').paint?.(); }
  $('shipSeg').querySelector('[data-v="6"]').disabled = setup.mode === 'mega';
}
segs('shipSeg', 'ships'); segs('diffSeg', 'difficulty'); segs('visSeg', 'vis'); segs('botsSeg', 'bots'); segs('modeSeg', 'mode'); segs('teamsSeg', 'teams'); shipHint();

document.addEventListener('click', e => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  audio.start(); audio.click();
  const go = b.dataset.go;
  if (go === 'quick') quickPlay();
  else if (go === 'tutorial') startGame({ ships: 2, difficulty: 'easy', tutorial: true });
  else if (go === 'setup' || go === 'practice') {
    setupMode = go === 'setup' ? 'make' : 'practice';
    $('setupTitle').textContent = setupMode === 'make' ? 'Make a game' : 'Practice';
    $('visRow').classList.toggle('hidden', setupMode !== 'make');
    $('onlineHint').classList.toggle('hidden', setupMode !== 'make');
    show('setup');
  }
  else if (go === 'join') joinOnline($('joinCode').value);
  else if (go === 'back') show(game && game.paused ? 'pause' : (returnTo === 'pause' && game ? 'pause' : 'home'));
  else show(go);
});
$('startBtn').addEventListener('click', () => {
  const noBots = setup.bots === 'off', mode = setup.mode, teams = setup.teams === 'on' && setup.ships >= 4;
  if (setupMode === 'make') hostOnline({ ships: setup.ships, difficulty: setup.difficulty, pub: setup.vis === 'public', noBots, mode, teams }, false);
  else startGame({ ships: setup.ships, difficulty: setup.difficulty, noBots, mode, teams });
});
$('joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') { audio.start(); joinOnline($('joinCode').value); } });

// ---------------- online ----------------
let net = null;   // the HostSession or ClientSession we're in, if any
const myCos = () => A.cosmeticsOf(account);

// a message panel with buttons: [label, onClick, big?]
function notice(title, text, buttons = [['Back', () => show('home')]]) {
  $('soonTitle').textContent = title; $('soonText').innerHTML = text;
  const row = $('soonRow'); row.innerHTML = '';
  for (const [label, fn, big] of buttons) { const b = document.createElement('button'); b.className = 'b ' + (big ? 'big' : 'small'); b.textContent = label; b.onclick = () => { audio.click(); fn(); }; row.appendChild(b); }
  show('soon');
}

function leaveOnline() { if (net) { try { net.close(); } catch (e) { /* gone */ } net = null; } }

function hostHooks() {
  return {
    onLobby: st => { if (current === 'lobby') renderLobby(st); lobbyState = st; },
    onStart: () => {},
    onRoster: id => { if (game) game.pirates.rebuild(game.match.pirates[id]); },
    onPlayers: msg => { if (game) game.toast(msg); },
  };
}

async function hostOnline(opts, autoStart) {
  leaveOnline();
  notice('Making your game', 'Getting a game code from the harbour master…', [['Cancel', () => { leaveOnline(); show('home'); }]]);
  const h = new HostSession({ ...opts, name: account.name, cos: myCos() }, hostHooks());
  net = h;
  try { await h.open(); }
  catch (e) {
    if (net !== h) return;
    net = null;
    notice("Couldn't go online", `${e.message} You can still play against bots.`, [['Back', () => show('home')], ['Practice', () => startGame({ ships: opts.ships, difficulty: opts.difficulty, noBots: opts.noBots, mode: opts.mode, teams: opts.teams }), true]]);
    return;
  }
  if (net !== h) { h.close(); return; }
  if (autoStart) hostStartMatch();
  else { lobbyState = h.lobbyState('host'); show('lobby'); renderLobby(lobbyState); }
}

function hostStartMatch() {
  if (!net || net.role !== 'host') return;
  if (net.match) net.endMatch();
  const m = net.start();
  startGame({ ships: net.opts.ships, difficulty: net.opts.difficulty, match: m, online: true, mode: m.mode, teams: m.teams });
}

async function joinOnline(raw) {
  const code = cleanRoomCode(raw);
  if (code.length < 4) { notice('Join a game', 'Type in the 5-letter code your friend gives you, then press join.'); return; }
  leaveOnline();
  notice('Joining', `Looking for game <b>${code}</b>…`, [['Cancel', () => { leaveOnline(); show('home'); }]]);
  const ok = await connectTo(code);
  if (!ok.ok) notice("Couldn't join", ok.why, [['Back', () => show('home')]]);
}

function clientHooks(c) {
  return {
    onLobby: st => { if (net !== c) return; lobbyState = st; if (!game) { show('lobby'); renderLobby(st); } },
    onStart: (m, msg) => { if (net !== c) return; startGame({ ships: msg.ships, difficulty: msg.diff, match: m, online: true, late: !!msg.late }); },
    onRoster: id => { if (game) { game.pirates.rebuild(game.match.pirates[id]); const p = game.match.pirates[id]; game.toast(p.isBot ? `${p.name} left (a bot takes over)` : `${p.name} joined`); } },
    onEnd: why => {
      if (net !== c) return;
      net = null;
      if (game) { W.scene.remove(game.root); W.camera.remove(game.vm); game = null; buildMenuWorld(); }
      if (document.pointerLockElement) document.exitPointerLock();
      notice('Game over', why, [['Main menu', () => show('home'), true]]);
    },
  };
}

async function connectTo(code) {
  const c = new ClientSession(null);
  c.hooks = clientHooks(c);
  net = c;
  const stage = st => { if (net === c && st === 'linking') $('soonText').innerHTML = `Found game <b>${code}</b>. Linking up with the host…`; };
  try { await c.join(code, account.name, myCos(), stage); }
  catch (e) { if (net === c) net = null; return { ok: false, why: e.message }; }
  // the host answers with the lobby, the game, or why not
  const t0 = performance.now();
  while (net === c && !c.lobby && !c.match && !c.endWhy && performance.now() - t0 < 8000) await new Promise(r => setTimeout(r, 100));
  if (net !== c) return { ok: true };
  if (c.endWhy || (!c.lobby && !c.match)) { const why = c.endWhy || 'The host didn\'t answer.'; c.close(); net = null; return { ok: false, why }; }
  return { ok: true };
}

// "Set sail": join a public game with room, or start one for others to drop into
async function quickPlay() {
  leaveOnline();
  let cancelled = false;
  notice('Finding a game', 'Looking for a public game to join…', [['Cancel', () => { cancelled = true; leaveOnline(); show('home'); }]]);
  const listed = await rooms.connect();
  if (cancelled) return;
  if (listed) {
    for (const r of rooms.joinable().slice(0, 3)) {
      // the room list is public data: never put its text in as HTML
      $('soonText').textContent = `Joining ${String(r.host).slice(0, 16)}'s game (${C.MODE_NAMES[r.mode] || 'Classic'}${r.teams ? ', two fleets' : ''})…`;
      const ok = await connectTo(r.code);
      if (cancelled) { leaveOnline(); return; }
      if (ok.ok) return;
    }
  }
  if (cancelled) return;
  // nobody about: start a public game with bots; anyone who comes along drops straight in
  hostOnline({ ships: 2, difficulty: 'normal', pub: listed }, true);
}

let lobbyState = null;
function renderLobby(st) {
  if (!st) return;
  const isHost = net && net.role === 'host';
  $('lobbyCode').textContent = st.code;
  $('hostOpts').classList.toggle('hidden', !isHost);
  $('lobbyStart').classList.toggle('hidden', !isHost);
  const L = C.layoutFor(st.ships, st.mode), colors = colorsFor();
  $('lobbyHint').innerHTML = isHost
    ? `Give your friends the code. They type it into the box on the main menu. ${st.pub ? 'Anyone can find this game from <b>Set sail</b> too.' : 'Only people with the code can join.'} Bots fill any empty spots.`
    : `Waiting for the host to start. Click a ship to swap crews.`;
  if (st.bots === false) $('lobbyHint').innerHTML = $('lobbyHint').innerHTML.replace('Bots fill any empty spots.', 'Bots are off, so empty spots stay empty.');
  for (const [id, key] of [['lobbyShips', 'ships'], ['lobbyVis', 'vis']]) $(id).querySelectorAll('button').forEach(b => b.classList.toggle('on', key === 'ships' ? Number(b.dataset.v) === st.ships : b.dataset.v === (st.pub ? 'public' : 'private')));
  $('lobbyBots').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === (st.bots === false ? 'off' : 'on')));
  $('lobbyMode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === (st.mode || 'classic')));
  $('lobbyTeams').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.v === (st.teams ? 'on' : 'off')); b.disabled = st.ships === 2 && b.dataset.v === 'on'; });
  $('lobbyShips').querySelector('[data-v="6"]').disabled = st.mode === 'mega';
  $('lobbyHint').innerHTML += `<br>${modeLine(st.ships, st.mode || 'classic', !!st.teams)}`;
  // crews in even rows: 2 or 4 across, 6 as two rows of 3 (in team games, one fleet per row)
  $('lobbyShipsList').style.gridTemplateColumns = `repeat(${st.ships === 6 ? 3 : st.ships}, 1fr)`;
  $('lobbyShipsList').innerHTML = Array.from({ length: st.ships }, (_, s) => {
    const crew = st.players.filter(p => p.ship === s);
    const mine = crew.some(p => p.you || (isHost && p.host));
    const rows = crew.map(p => `<div class="who">${p.name.replace(/</g, '')}${p.host ? ' <span class="host">host</span>' : ''}</div>`).join('')
      + Array.from({ length: Math.max(0, L.crew - crew.length) }, () => `<div class="who bot">${st.bots === false ? 'empty' : 'bot'}</div>`).join('');
    return `<button class="lship${mine ? ' mine' : ''}${crew.length >= L.crew ? ' full' : ''}" data-ship="${s}"><h4 style="color:${colors[s]}">${C.SHIP_NAMES[s]}${st.teams && st.ships >= 4 ? ` <small>${C.TEAM_NAMES[Math.floor(s / (st.ships / 2))]}</small>` : ''}</h4>${rows}${mine ? '' : crew.length < L.crew ? '<div class="join">Click to join this crew</div>' : ''}</button>`;
  }).join('');
}
$('lobbyShipsList').addEventListener('click', e => {
  const b = e.target.closest('.lship'); if (!b || !net) return;
  audio.click();
  const s = Number(b.dataset.ship);
  if (net.role === 'host') net.pick(net.players[0], s); else net.pick(s);
});
$('lobbyShips').addEventListener('click', e => { const b = e.target.closest('button'); if (b && net && net.role === 'host') { audio.click(); net.setShips(Number(b.dataset.v)); } });
$('lobbyBots').addEventListener('click', e => { const b = e.target.closest('button'); if (b && net && net.role === 'host') { audio.click(); net.setBots(b.dataset.v === 'on'); } });
$('lobbyMode').addEventListener('click', e => { const b = e.target.closest('button'); if (b && net && net.role === 'host') { audio.click(); net.setMode(b.dataset.v); } });
$('lobbyTeams').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled && net && net.role === 'host') { audio.click(); net.setTeams(b.dataset.v === 'on'); } });
$('lobbyVis').addEventListener('click', e => { const b = e.target.closest('button'); if (b && net && net.role === 'host') { audio.click(); net.setPublic(b.dataset.v === 'public'); } });
$('lobbyStart').addEventListener('click', () => { audio.click(); hostStartMatch(); });
$('lobbyLeave').addEventListener('click', () => { audio.click(); leaveOnline(); show('home'); });
$('copyCode').addEventListener('click', () => { try { navigator.clipboard.writeText($('lobbyCode').textContent); $('copyCode').textContent = 'Copied'; setTimeout(() => { $('copyCode').textContent = 'Copy'; }, 1500); } catch (e) { /* no clipboard */ } });

// ---------------- account ----------------
function refreshAccount() {
  $('nameInput').value = account.name;
  const s = account.stats;
  $('statGrid').innerHTML = [['Doubloons', account.doubloons], ['Games', s.matches], ['Wins', s.wins], ['Knockouts', s.knockouts], ['Planks', s.planks]].map(([k, v]) => `<div><b>${v}</b>${k}</div>`).join('');
  $('codeMsg').textContent = '';
}
// letters, numbers, spaces, ' and - only; what's typed is cleaned in the box itself, and a blank name becomes "Pirate"
$('nameInput').addEventListener('input', e => {
  const el = e.target, clean = el.value.replace(/[^\w '\-]/g, '').replace(/^\s+/, '').replace(/\s{2,}/g, ' ').slice(0, 16);
  if (clean !== el.value) el.value = clean;
  account.name = clean.trim() || 'Pirate'; A.saveAccount(account);
});
$('nameInput').addEventListener('blur', e => { e.target.value = account.name; });
$('diceBtn').addEventListener('click', () => { account.name = A.randomName(); A.saveAccount(account); refreshAccount(); });
$('dlBtn').addEventListener('click', () => A.downloadCode(account));
$('loadBtn').addEventListener('click', () => {
  const a = A.readCode($('codeInput').value);
  if (!a) { $('codeMsg').textContent = "That code didn't work. Check it was copied in full."; return; }
  account = a; A.saveAccount(account); refreshAccount(); $('codeMsg').textContent = `Welcome back, ${account.name}!`;
});

// ---------------- settings ----------------
const sliders = [['sSens', 'sens', v => v.toFixed(2)], ['sFov', 'fov', v => v.toFixed(0)], ['sBright', 'bright', v => Math.round(v * 100) + '%'], ['sVol', 'vol', v => Math.round(v * 100) + '%'], ['sMusic', 'music', v => Math.round(v * 100) + '%']];
const checks = [['sInvert', 'invert'], ['sGuide', 'guide'], ['sCb', 'colorblind'], ['sShake', 'shake']];
function refreshSettings() {
  for (const [id, key, fmt] of sliders) { const el = $(id); el.value = settings[key]; el.nextElementSibling.textContent = fmt(Number(settings[key])); }
  for (const [id, key] of checks) $(id).checked = !!settings[key];
  $('sQuality').value = settings.quality;
}
for (const [id, key, fmt] of sliders) $(id).addEventListener('input', e => { settings[key] = Number(e.target.value); e.target.nextElementSibling.textContent = fmt(settings[key]); applySettings(); });
for (const [id, key] of checks) $(id).addEventListener('change', e => { settings[key] = e.target.checked; applySettings(); });
$('sQuality').addEventListener('change', e => { settings.quality = e.target.value; applySettings(); });
function applySettings() {
  A.saveSettings(settings);
  audio.vol = settings.vol; audio.musicVol = settings.music; audio.applyVolume();
  W.camera.fov = settings.fov; W.camera.updateProjectionMatrix();
  W.setBrightness(settings.bright); W.setQuality(settings.quality);
}

// ---------------- shop ----------------
let shopState = null, shopTab = 'hats', shopPick = A.SHOP[0].items.find(it => A.wearing(account, it)) || A.SHOP[0].items[0];
const tabItems = () => A.SHOP.find(t => t.tab === shopTab).items;
function openShop() {
  for (const el of document.querySelectorAll('.coinCount2')) el.textContent = account.doubloons.toLocaleString();
  document.querySelectorAll('#shop .tab').forEach(b => b.classList.toggle('on', b.dataset.tab === shopTab));
  $('shelf').innerHTML = tabItems().map((it, n) => {
    const worn = A.wearing(account, it), owned = A.owns(account, it);
    const tag = worn ? '<div class="tag">Wearing</div>' : owned ? '<div class="tag">Owned</div>' : `<div class="tag${account.doubloons < it.price ? ' poor' : ''}"><span class="coin"></span> ${it.price.toLocaleString()}</div>`;
    return `<div class="item${shopPick === it ? ' sel' : ''}${worn ? ' worn' : ''}" data-n="${n}"><div class="slot" data-n="${n}"></div><div class="nm">${it.name}</div>${tag}</div>`;
  }).join('');
  shopPreview();
  if (!shopState) startShop3d();
  else shopState.refresh();
}
function shopPreview() {
  const it = shopPick, worn = A.wearing(account, it), owned = A.owns(account, it);
  $('prevName').textContent = it.name;
  const what = { hat: 'hat', outfit: 'outfit', beard: 'beard', patch: 'look', pet: 'pet', skin: 'gun skin', trail: 'trail', emote: 'emote' }[it.slot];
  $('prevText').textContent = worn ? `You're wearing this.` : owned ? (it.price ? 'You own this.' : 'Free for everyone.') : account.doubloons >= it.price ? `${it.price.toLocaleString()} doubloons. Only you see it on your own screen in the shop, but everyone sees it in battle.` : `You need ${(it.price - account.doubloons).toLocaleString()} more doubloons. Win battles, knock pirates out and patch your ship to earn them.`;
  if (!worn && (it.slot === 'trail' || it.slot === 'emote')) $('prevText').textContent += it.slot === 'trail' ? ' Trails follow you when you fly from the player cannon or ride a zipline.' : ' Press B in battle to do it.';
  const b = $('buyBtn');
  if (worn) { b.textContent = 'Wearing it'; b.disabled = true; }
  else if (owned) { b.textContent = it.slot === 'skin' ? 'Use this skin' : it.slot === 'pet' ? (it.id === 'none' ? 'Leave pets at home' : 'Take this pet') : it.slot === 'trail' ? (it.id === 'none' ? 'No trail' : 'Use this trail') : it.slot === 'emote' ? 'Use this emote (B)' : `Wear this ${what}`; b.disabled = false; }
  else { b.innerHTML = `Buy for <span class="coin"></span> ${it.price.toLocaleString()}`; b.disabled = account.doubloons < it.price; }
}
document.querySelectorAll('#shop .tab').forEach(b => b.addEventListener('click', () => {
  audio.click(); shopTab = b.dataset.tab;
  shopPick = tabItems().find(it => A.wearing(account, it)) || tabItems()[0];
  openShop();
}));
$('shelf').addEventListener('click', e => { const it = e.target.closest('.item'); if (!it) return; audio.click(); shopPick = tabItems()[Number(it.dataset.n)]; openShop(); });
$('buyBtn').addEventListener('click', () => {
  const it = shopPick;
  if (!A.owns(account, it)) {
    if (account.doubloons < it.price) return;
    account.doubloons -= it.price; account.owned.push(A.itemKey(it));
    audio.sparkle(null);
  } else audio.click();
  account[it.slot] = it.id; A.saveAccount(account); openShop();
});
// the cosmetics to show on the shop's pirate: what you wear, with the picked item tried on
const tryOn = () => ({ ...A.cosmeticsOf(account), [shopPick.slot]: shopPick.id });
function startShop3d() {
  const r = new THREE.WebGLRenderer({ canvas: $('shop3d'), antialias: true });
  r.setPixelRatio(Math.min(2, devicePixelRatio)); r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.setScissorTest(true);
  // the little spinning previews go on a see-through canvas above the paper cards
  const over = new THREE.WebGLRenderer({ canvas: $('shop3dTop'), antialias: true, alpha: true });
  over.setPixelRatio(Math.min(2, devicePixelRatio)); over.outputColorSpace = THREE.SRGBColorSpace; over.setClearColor(0x000000, 0); over.setScissorTest(true);
  const s = new THREE.Scene(); s.background = new THREE.Color('#1c1008');
  const cam = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
  s.add(new THREE.HemisphereLight(0xffe2b8, 0x2a1408, 0.75));
  const lamp = new THREE.PointLight(0xffc870, 40, 14, 1.6); lamp.position.set(-1, 3, 2.5); lamp.castShadow = true; s.add(lamp);
  const rim = new THREE.DirectionalLight(0x9fc4ff, 0.8); rim.position.set(-4, 3, -3); s.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshLambertMaterial({ color: 0x7a5232 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; s.add(floor);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(20, 6), new THREE.MeshLambertMaterial({ color: 0x4a2c18 })); wall.position.set(0, 3, -2); s.add(wall);
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.12, 12), new THREE.MeshLambertMaterial({ color: 0x4a2e1a, flatShading: true })); pl.position.set(-2.05, 0.06, 0); s.add(pl);
  const fakePirate = (cos, id = 1) => ({ id, name: account.name, cosmetics: cos, home: { id: 0 } });
  let avatar = null;
  function makeAvatar() {
    if (avatar) s.remove(avatar.g);
    avatar = buildPirate(fakePirate(tryOn()), colorsFor()[0]);
    avatar.g.position.set(-2.05, 0.12, 0); avatar.g.rotation.y = shopTab === 'pets' ? 1.1 : 0.45;
    for (const k in avatar.guns) avatar.guns[k].visible = k === 'musket';
    avatar.armR.rotation.x = shopTab === 'skins' ? -1.2 : -0.3;
    s.add(avatar.g);
  }
  makeAvatar();
  // one little scene per shelf item, framed on the part of a pirate that item changes
  const slotScene = (it) => {
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xfff4e0, 0x6a4a30, 1.6));
    const d = new THREE.DirectionalLight(0xffffff, 1.4); d.position.set(1, 2, 2); sc.add(d);
    const c = new THREE.PerspectiveCamera(30, 130 / 96, 0.1, 20);
    let spin, anim = null;
    if (it.slot === 'hat') { spin = makeHat(it.id); c.position.set(0, 0.55, 1.55); c.lookAt(0, 0.12, 0); }
    else if (it.slot === 'skin') {
      spin = new THREE.Group(); const gun = I.musket(); applyGunSkin(gun, it.id); gun.rotation.y = Math.PI / 2; spin.add(gun);
      c.position.set(0, 0.3, 2.35); c.lookAt(0, 0, 0);
    } else if (it.slot === 'trail') {
      // a little swirl of the trail's colours
      spin = new THREE.Group();
      const cols = TRAIL_COLORS[it.id] || [0x6b5a44];
      for (let i = 0; i < 18; i++) {
        const a = i / 18 * Math.PI * 3, r = 0.15 + i * 0.022;
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 + i * 0.004, 0), new THREE.MeshLambertMaterial({ color: cols[i % cols.length], transparent: !TRAIL_COLORS[it.id], opacity: TRAIL_COLORS[it.id] ? 1 : 0.25 }));
        b.position.set(Math.cos(a) * r, -0.25 + i * 0.03, Math.sin(a) * r); spin.add(b);
      }
      c.position.set(0, 0.25, 1.6); c.lookAt(0, 0.02, 0);
    } else if (it.slot === 'emote') {
      const v = buildPirate(fakePirate({ ...A.DEFAULTS, hat: 'bandana' }, 1), colorsFor()[0]);
      for (const k in v.guns) v.guns[k].visible = false;
      spin = v.g; anim = tt => poseEmote(v, it.id, tt % EMOTE_TIME);
      c.position.set(0, 1.0, 3.1); c.lookAt(0, 0.85, 0);
    } else if (it.slot === 'pet' && it.id !== 'none') {
      spin = makePet(it.id); spin.scale.setScalar(2.2); anim = spin.userData.anim; spin.userData.y0 = -0.3;
      c.position.set(0, 0.25, 1.9); c.lookAt(0, 0.1, 0);
    } else {
      const cos = { ...A.DEFAULTS, hat: it.slot === 'outfit' ? 'none' : 'bandana', [it.slot]: it.id };
      const v = buildPirate(fakePirate(cos, 1), colorsFor()[0]);
      for (const k in v.guns) v.guns[k].visible = false;
      spin = v.g;
      if (it.slot === 'outfit') { c.position.set(0, 1.12, 1.75); c.lookAt(0, 1.05, 0); }
      else { c.position.set(0, 1.62, 1.15); c.lookAt(0, 1.52, 0); }
    }
    sc.add(spin);
    // hats spin all the way round; everything else sways so you see the front
    return { sc, c, spin, anim, sway: it.slot !== 'hat' && it.slot !== 'trail', base: it.slot === 'pet' ? 0.5 : 0 };
  };
  const slots = () => [...document.querySelectorAll('#shelf .slot')].map((el, i) => ({ el, ...slotScene(tabItems()[Number(el.dataset.n)]), phase: i * 0.7 }));
  let list = slots(), t = 0;
  shopState = {
    refresh() { list = slots(); makeAvatar(); },
    frame(dt) {
      t += dt;
      const w = innerWidth, h = innerHeight;
      r.setSize(w, h, false);
      cam.aspect = w / h; cam.position.set(-1.6, 1.4, 5.6); cam.lookAt(-2.05, 1.2, 0);
      cam.setViewOffset(w, h, -w * 0.36, h * 0.1, w, h);
      r.setScissor(0, 0, w, h); r.setViewport(0, 0, w, h);
      if (avatar.pet) avatar.pet.userData.anim(t);
      if (shopTab === 'emotes') poseEmote(avatar, shopPick.id, t % (EMOTE_TIME + 0.6));
      r.render(s, cam);
      // the shelf scrolls, so only draw the part of each item that's inside it
      const sh = $('shelf').getBoundingClientRect();
      over.setSize(w, h, false);
      over.setScissor(0, 0, w, h); over.clear();
      for (const sl of list) {
        const b = sl.el.getBoundingClientRect();
        const top = Math.max(b.top, sh.top), bottom = Math.min(b.bottom, sh.bottom);
        if (bottom <= top) continue;
        over.setScissor(b.left, h - bottom, b.width, bottom - top); over.setViewport(b.left, h - b.bottom, b.width, b.height);
        sl.spin.rotation.y = sl.sway ? sl.base + Math.sin(t * 0.9 + sl.phase) * 0.6 : t * 1.3 + sl.phase;
        if (sl.anim) sl.anim(t + sl.phase);
        over.autoClear = false; over.clearDepth(); over.render(sl.sc, sl.c); over.autoClear = true;
      }
    },
  };
}
function closeShop() { /* the shop canvas just sits hidden */ }

// ---------------- input ----------------
const keys = new Set();
let mouseDown = false, rightDown = false, locked = P.has('test');
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (!game) return;
  if (e.code === 'Tab') { e.preventDefault(); $('board').classList.remove('hidden'); game.drawBoard(); }
  if (e.code === 'Digit1') game.local && (game.local.input.slot = 1);
  if (e.code === 'Digit2') game.local && (game.local.input.slot = 2);
  if (e.code === 'Digit3') game.local && (game.local.input.slot = 3);
  if (game.canWatch() && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) game.cycleWatch(e.code === 'ArrowRight' ? 1 : -1);
  if (game.canWatch() && e.code === 'Space') { game.watch = -1; e.preventDefault(); }
  if (e.code === 'Digit4') game.local && (game.local.input.slot = 4);
  if (e.code === 'KeyV' && !e.repeat && game.local && game.local.alive) game.openChat();
  if (e.code === 'KeyB' && !e.repeat && game && game.local && game.local.alive) game.doEmote();
  if (e.code === 'KeyM') { audio.muted = !audio.muted; audio.applyVolume(); }
  if (e.code === 'Escape' && current === 'pause') resume();
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'Tab') $('board').classList.add('hidden'); if (e.code === 'KeyV' && game) game.closeChat(true); });
addEventListener('mousedown', e => { if (!game || !locked) return; if (e.button === 0) mouseDown = true; if (e.button === 2) rightDown = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false; if (e.button === 2) rightDown = false; });
// let go of everything when the window loses focus, so nobody keeps walking or firing while tabbed away
addEventListener('blur', () => { keys.clear(); mouseDown = false; rightDown = false; });
addEventListener('contextmenu', e => { if (game) e.preventDefault(); });
addEventListener('wheel', e => { if (game && game.local && locked) { const n = C.SLOTS.length, i = C.SLOTS.indexOf(game.local.slot); game.local.input.slot = ((i + (e.deltaY > 0 ? 1 : -1) + n) % n) + 1; } });
addEventListener('mousemove', e => {
  if (!game || !locked || !game.local) return;
  const p = game.local;
  if (game.chat) { game.chatMove(e.movementX, e.movementY); return; }   // the chat wheel takes the mouse while it's open
  const zoomK = p.input.aim ? (C.GUNS[p.gun()].zoom / settings.fov) : 1;
  const k = 0.0022 * settings.sens * (p.manning || p.inPC ? 0.55 : 1) * zoomK;
  p.input.dyaw -= e.movementX * k;
  p.input.dpitch -= e.movementY * k * (settings.invert ? -1 : 1);
});
W.renderer.domElement.addEventListener('click', () => { if (game && current === 'hud' && !locked) W.renderer.domElement.requestPointerLock?.(); });
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === W.renderer.domElement || P.has('test');
  if (!locked && game && current === 'hud' && game.match.state !== 'over' && !game.noLock) pause();
});
function pause() { if (!game) return; game.paused = !game.net; show('pause'); }
function resume() { if (!game) return; game.paused = false; show('hud'); W.renderer.domElement.requestPointerLock?.(); }
$('resume').addEventListener('click', resume);
$('quit').addEventListener('click', () => endGame(false));
$('again').addEventListener('click', () => {
  if (net && net.role === 'host') hostStartMatch();
  else if (net) { $('again').disabled = true; $('again').textContent = 'Waiting for the host…'; }
  else startGame(game ? { ships: game.opts.ships, difficulty: game.opts.difficulty, noBots: game.opts.noBots, mode: game.opts.mode, teams: game.opts.teams } : { ships: 2, difficulty: 'normal' });
});
$('toMenu').addEventListener('click', () => endGame(false));

// ---------------- a game ----------------
const TIPS = [
  'A lit powder keg can be defused. Stand still right next to it and hold <kbd>F</kbd> for one second. Moving cancels it!',
  'Smash their respawn platforms. Once all four are gone, their pirates stay out when they go down.',
  'Planks from the barrels in the hold can go anywhere: patch holes, cover gaps, even make a bridge.',
  'The player cannon needs 20 seconds between launches, and anyone can use any ship\'s one. Guard yours!',
  'A cannonball landing close by can blow pirates clean overboard. Don\'t stand near the edge.',
  'Climb the crow\'s nest with <kbd>E</kbd> at the main mast for a musket sniper perch.',
  'Swap between the musket and the blunderbuss at the weapon rack. Smash theirs and they\'re stuck.',
  'A cannonball that hits a keg sets it off right where it is. Keep yours somewhere safe.',
];
const LOAD_LINES = ['Hoisting the sails…', 'Loading the cannons…', 'Swabbing the decks…', 'Filling the plank barrels…', 'Hiding the powder keg…', 'Feeding the parrot…'];

async function startGame(opts) {
  audio.start();
  if (game) { W.scene.remove(game.root); W.camera.remove(game.vm); game = null; }
  show('loading');
  $('tipText').innerHTML = TIPS[(Math.random() * TIPS.length) | 0];
  const md = opts.match ? opts.match.mode : opts.mode || 'classic', tm = opts.match ? opts.match.teams : !!opts.teams;
  $('loadInfo').innerHTML = opts.tutorial ? 'Tutorial &middot; take your time, nobody fires back' : `${opts.online ? `Online &middot; game <b>${net ? net.code : ''}</b>` : 'Practice'} &middot; <b>${C.MODE_NAMES[md] || 'Classic'}</b>${tm ? ' &middot; two fleets' : ''}<br>${modeLine(opts.ships, md, tm)}`;
  $('again').disabled = false; $('again').textContent = 'Play again';
  const step = async (pct) => {
    $('loadBar').style.width = pct + '%'; $('loadPct').textContent = pct + '%';
    $('loadStatus').textContent = LOAD_LINES[Math.min(LOAD_LINES.length - 1, Math.floor(pct / 18))];
    await new Promise(r => setTimeout(r, 60));
  };
  await step(5);
  dropMenuWorld();
  const spectate = P.has('spectate') || opts.spectate;
  const match = opts.match || new Match({ ships: opts.ships, difficulty: opts.difficulty, playerName: account.name, cosmetics: myCos(), spectate, humanShip: 0, endless: !!opts.tutorial, noBots: !!opts.noBots && !opts.tutorial, mode: opts.tutorial ? 'classic' : opts.mode, teams: !opts.tutorial && !!opts.teams, countdown: opts.tutorial ? 0.5 : undefined, warmup: opts.tutorial || opts.noWarmup ? 0 : C.WARMUP });
  await step(25);
  const root = new THREE.Group(); W.scene.add(root);
  const colors = colorsFor();
  const views = [];
  for (const s of match.ships) { views.push(new ShipView(root, s, colors[s.id])); await step(25 + Math.round(45 * views.length / match.ships.length)); }
  const pirates = new PiratesView(root, match, colors);
  const kegs = new KegsView(root, match);
  const fx = new Fx(root, colors);
  await step(85);
  game = new Game(match, opts, { root, views, pirates, kegs, fx, colors, net: opts.online ? net : null });
  if (opts.late) game.toast('You took over a bot. Welcome aboard!');
  if (opts.tutorial) game.tutorial = new Tutorial(game);
  await step(100);
  await new Promise(r => setTimeout(r, 250));
  show('hud');
  if (!spectate && !P.has('test')) { game.noLock = false; try { W.renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); } catch (e) { /* needs a click */ } }
  audio.startMusic();
}

function endGame(fromResults) {
  leaveOnline();
  if (game && game.tutorial) game.tutorial.close();
  if (game) { W.scene.remove(game.root); W.camera.remove(game.vm); game = null; }
  if (document.pointerLockElement) document.exitPointerLock();
  buildMenuWorld();
  show('home');
}

class Game {
  constructor(match, opts, v) {
    this.match = match; this.opts = opts; Object.assign(this, v);
    this.bots = new BotDirector(match);
    this.ropes = new RopesView(match, this.root);
    // just for looks: lanterns for the night, sharks, the kraken, and an animal on every deck
    this.lanterns = new Lanterns(match, this.root, settings.quality);
    this.sharks = new Sharks(match, this.root);
    this.kraken = new Kraken(match, this.root);
    this.animals = new ShipAnimals(match, this.root);
    this.local = match.pirates.find(p => p.isLocal) || null;
    this.paused = false; this.acc = 0; this.shake = 0; this.feed = []; this.hudT = 0; this.resultsShown = false;
    $('feed').innerHTML = '';   // the last match's lines don't follow you in
    this.noLock = !this.local;
    this.spectateT = 0;
    // first-person hands
    this.vm = new THREE.Group(); W.camera.add(this.vm);
    this.vmGuns = { musket: I.musket(), blunderbuss: I.blunderbuss(), flintlock: I.flintlock(), cutlass: I.cutlass(), hook: I.hookGun() };
    for (const k in this.vmGuns) { const g = this.vmGuns[k]; g.position.set(0.24, -0.25, -0.55); g.scale.setScalar(0.75); g.visible = false; this.vm.add(g); }
    this.vmGuns.flintlock.scale.setScalar(0.85); this.vmGuns.hook.scale.setScalar(0.9);
    if (this.local) for (const k in this.vmGuns) applyGunSkin(this.vmGuns[k], (this.local.cosmetics || {}).skin);
    this.vmKeg = I.powderKeg(); this.vmKeg.position.set(0, -0.85, -0.8); this.vmKeg.scale.setScalar(0.8); this.vmKeg.visible = false; this.vm.add(this.vmKeg);
    this.vmPlanks = new THREE.Group();
    for (let n = 0; n < 2; n++) { const pk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.025, 0.6), new THREE.MeshLambertMaterial({ color: 0xc79a63 })); pk.position.set(-0.3, -0.3 + n * 0.03, -0.55); pk.rotation.y = 0.25; this.vmPlanks.add(pk); }
    this.vm.add(this.vmPlanks);
    this.recoil = 0;
    // plank ghost
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(C.PLANK.len, C.PLANK.thick, C.PLANK.wide), new THREE.MeshBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.4, depthWrite: false }));
    this.ghost.visible = false; this.root.add(this.ghost);
    // outline round a cracked block you can fix
    this.fixBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(C.CELL * 1.06, C.CELL * 1.06, C.CELL * 1.06)), new THREE.LineBasicMaterial({ color: 0x7dff8a, transparent: true, opacity: 0.9, depthTest: false }));
    this.fixBox.renderOrder = 5; this.fixBox.visible = false; this.root.add(this.fixBox);
    this.killCam = null;
    this.buildShipTop();
    if (match.state === 'warmup') setTimeout(() => { if (game === this) { this.big('Warm-up!', 2.5); this.toast(`${Math.round(match.warmup)} seconds to mess about: instant reloads, and nothing counts.`); } }, 600);
  }

  // ---------- per frame ----------
  frame(dt) {
    this.tick(dt);
    this.draw(dt);
  }

  // run the match forward (no drawing). Also called from a background timer while a host's tab is hidden.
  tick(dt) {
    const m = this.match, p = this.local;
    if (!this.paused || this.net) {
      this.acc += Math.min(dt, 0.1);
      while (this.acc >= 1 / 60) {
        this.acc -= 1 / 60;
        if (p) this.readInput(p);
        if (this.net && this.net.role === 'client') {
          // someone else is hosting: they run the match, we keep our copy up to date
          this.net.step(1 / 60);
        } else {
          if (this.net) this.net.beforeTick();
          if (!this.tutorial) this.bots.update(1 / 60);   // in the tutorial everyone else just stands about
          m.update(1 / 60);
          if (this.net) this.net.afterTick();
        }
        this.handleEvents();
      }
    }
  }

  draw(dt) {
    const m = this.match, p = this.local;
    const t = m.t;
    for (const v of this.views) v.update(t);
    this.updateCamera(dt);
    this.pirates.update(t, p && p.alive && !p.flying ? p.id : -1, W.camera.position, p ? p.home : null);
    this.trails(dt);
    this.kegs.update(t);
    this.ropes.update(t);
    this.footsteps(dt);
    if (this.net && this.net.role === 'client') for (const q of m.pirates) if (q.swingT > 0) q.swingT = Math.max(0, q.swingT - dt);
    for (const s of m.ships) if (s.keg.state === 'lit') this.fx.sparks(s.keg.ship.toWorld(new THREE.Vector3(s.keg.pos.x + 0.2, s.keg.pos.y + 0.9, s.keg.pos.z)));
    this.updateGuide(t);
    this.fx.update(dt, m);
    this.updateViewModel(dt);
    W.setAtmosphere(m.weather, m.night, t, W.camera.position, dt);
    audio.setRain(W.atmos.rain || 0);
    this.lanterns.update(t, m.night);
    this.sharks.update(t, dt, at => { audio.chomp(at); this.fx.splash(at, true); });
    this.kraken.update(t, dt);
    this.animals.update(t, dt);
    W.update(t, W.camera.position);
    audio.setListener(W.camera.position.x, W.camera.position.y, W.camera.position.z, this.camYaw || 0);
    this.hudT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.updateHud(); }
    this.updateLiveHud(t);
    if (this.tutorial) this.tutorial.update(dt);
    if (m.state === 'over' && m.overT > 3 && !this.resultsShown) this.showResults();
  }

  readInput(p) {
    const inp = p.input;
    inp.mx = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
    inp.mz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
    inp.jump = keys.has('Space');
    inp.use = keys.has('KeyE');
    inp.alt = keys.has('KeyF');
    inp.place = keys.has('KeyR');
    inp.bomb = keys.has('KeyG');
    inp.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
    inp.crouch = keys.has('KeyC');
    // aiming down the sights: guns only (not the cutlass or the hook)
    inp.aim = rightDown && locked && this.firstPerson() && !p.keg && !!C.GUNS[p.gun()].zoom;
    inp.fire = mouseDown && locked;
  }

  firstPerson() {
    const p = this.local;
    return p && p.alive && !p.manning && !p.inPC && !p.flying;
  }

  // ---------- camera ----------
  updateCamera(dt) {
    const m = this.match, p = this.local, cam = W.camera;
    const V3 = () => new THREE.Vector3();
    let pos, look = null, quat = null;
    if (p && p.alive) {
      const s = p.ship;
      if (p.flying) {
        const dir = p.flyVel.clone().normalize();
        pos = p.flyPos.clone().addScaledVector(dir, -3).add(V3().set(0, 1.2, 0));
        look = p.flyPos.clone().addScaledVector(dir, 6);
      } else if (p.manning) {
        const c = p.manning;
        pos = s.toWorld(V3().set(c.pivot.x - Math.sin(c.yaw) * 2.6, c.pivot.y + 1.35, c.pivot.z - Math.cos(c.yaw) * 2.6));
        const d = V3().set(Math.sin(c.yaw) * Math.cos(c.pitch), Math.sin(c.pitch), Math.cos(c.yaw) * Math.cos(c.pitch));
        look = s.toWorld(V3().copy(c.pivot).addScaledVector(d, 14));
      } else if (p.inPC) {
        const c = p.inPC;
        const mz = m.pcMuzzle(c);
        pos = mz.pos.clone().addScaledVector(mz.dir, 0.35);
        look = pos.clone().addScaledVector(mz.dir, 14);
      } else {
        const wantY = p.pos.y + p.eyeH;
        if (this.eyeShip !== s || this.eyeTp !== p.tp || this.eyeY == null || Math.abs(this.eyeY - wantY) > 1.6) this.eyeY = wantY;
        else if (wantY > this.eyeY) this.eyeY += (wantY - this.eyeY) * Math.min(1, dt * 12);   // stepping up: glide
        else this.eyeY = Math.max(wantY, this.eyeY + (wantY - this.eyeY) * Math.min(1, dt * 20));   // going down: follow quickly
        this.eyeShip = s; this.eyeTp = p.tp;
        pos = s.toWorld(V3().set(p.pos.x, this.eyeY, p.pos.z));
        quat = s.quat.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(p.pitch, p.yaw + Math.PI, 0, 'YXZ')));
      }
    } else if (this.killCam && p && !p.alive && !p.out && m.state !== 'over') {
      // kill cam: stay where you went down and turn to look at whoever got you
      const kc = this.killCam, q = m.pirates[kc.by];
      kc.t += dt;
      if (q.alive) kc.at = q.flying ? q.flyPos.clone() : q.ship.toWorld(V3().set(q.pos.x, q.pos.y + 1.1, q.pos.z));
      pos = kc.from;
      const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, kc.at, V3().set(0, 1, 0)));
      kc.quat.slerp(want, Math.min(1, dt * (kc.t < 0.4 ? 1.5 : 5)));
      quat = kc.quat;
      kc.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(2.4 / Math.max(1, pos.distanceTo(kc.at)))), 14, settings.fov);
    } else {
      // knocked out or watching: follow a pirate you picked, circle over your ship, or over the whole ring
      this.killCam = null;
      this.spectateT += dt;
      const focus = p && !p.out && !p.home.out ? p.home : null;
      const w = this.watchTarget();
      if (w) {
        const at = w.flying ? w.flyPos.clone() : w.ship.toWorld(V3().set(w.pos.x, w.pos.y + 1.2, w.pos.z));
        const back = w.flying ? w.flyVel.clone().setY(0).normalize().negate() : w.ship.dirToWorld(V3().set(-Math.sin(w.yaw), 0, -Math.cos(w.yaw)));
        const want = at.clone().addScaledVector(back, 3.4).add(V3().set(0, 1.3, 0));
        this.watchPos = this.watchPos && this.watchPos.distanceTo(want) < 12 ? this.watchPos.lerp(want, Math.min(1, dt * 6)) : want;
        pos = this.watchPos.clone(); look = at;
      } else if (focus) {
        const a = this.spectateT * 0.25;
        pos = V3().set(focus.cx + Math.cos(a) * 18, 11, focus.cz + Math.sin(a) * 18);
        look = V3().set(focus.cx, 2, focus.cz);
      } else {
        const R = m.layout.radius, a = this.spectateT * 0.08;
        pos = V3().set(Math.cos(a) * R * 1.7, R * 0.95, Math.sin(a) * R * 1.7);
        look = V3().set(0, 0, 0);
      }
    }
    // test pages can park the camera anywhere (window.__camAt = { pos, look })
    if (P.has('test') && window.__camAt) { pos = window.__camAt.pos; look = window.__camAt.look; quat = null; }
    cam.position.copy(pos);
    if (quat) cam.quaternion.copy(quat); else cam.lookAt(look);
    if (this.shake > 0 && settings.shake) {
      cam.position.add(V3().set((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake));
      this.shake = Math.max(0, this.shake - dt * 1.5);
    } else this.shake = 0;
    const fw = V3().set(0, 0, -1).applyQuaternion(cam.quaternion);
    this.camYaw = Math.atan2(-fw.x, -fw.z) + Math.PI;
    let wantFov = p && p.alive && p.input.aim && this.firstPerson() ? C.GUNS[p.gun()].zoom : settings.fov;
    if (this.killCam && this.killCam.fov && (!p || !p.alive)) wantFov = this.killCam.t < 0.5 ? settings.fov : this.killCam.fov;
    if (p && p.alive) this.killCam = null;
    const fov = cam.fov + (wantFov - cam.fov) * Math.min(1, dt * 14);
    if (Math.abs(fov - cam.fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    const scoped = p && p.alive && p.input.aim && this.firstPerson() && C.GUNS[p.gun()].scope && cam.fov < wantFov + 6;
    $('scope').classList.toggle('hidden', !scoped);
    this.scoped = scoped;
  }

  updateGuide(t) {
    const p = this.local;
    if (!p || !p.alive) { this.fx.hideGuide(); this.ghost.visible = this.fixBox.visible = false; return; }
    if (!settings.guide) this.fx.hideGuide();
    if (!settings.guide) { /* landing guide switched off */ }
    else if (p.manning) { const mm = this.match.cannonMuzzle(p.manning); this.fx.showGuide(mm.pos, mm.dir, t, mm.speed); }
    else if (p.inPC) { const mm = this.match.pcMuzzle(p.inPC); this.fx.showGuide(mm.pos, mm.dir, t, mm.speed); }
    else this.fx.hideGuide();
    // plank ghost
    const gh = this.firstPerson() ? this.match.plankGhost(p) : null;
    this.ghost.visible = !!gh && gh.repair == null;
    this.fixBox.visible = !!gh && gh.repair != null;
    if (this.fixBox.visible) {
      this.fixBox.position.copy(gh.ship.toWorld(gh.c));
      this.fixBox.quaternion.copy(gh.ship.quat);
      this.fixBox.material.opacity = 0.6 + Math.sin(t * 8) * 0.3;
    } else if (gh) {
      this.ghost.position.copy(gh.ship.toWorld(gh.c));
      this.ghost.quaternion.copy(gh.ship.quat).multiply(gh.q);
      this.ghost.material.color.set(gh.blocked ? 0xff5040 : 0x7dff8a);
    }
  }

  updateViewModel(dt) {
    const p = this.local, fp = this.firstPerson();
    this.vm.visible = !!fp && !(p && (p.zip || p.zipping));
    if (!this.vm.visible) return;
    const gun = p.gun();
    for (const k in this.vmGuns) this.vmGuns[k].visible = !p.keg && k === gun;
    this.vmKeg.visible = !!p.keg;
    this.vmPlanks.visible = p.planks > 0 && !p.keg;
    this.recoil = Math.max(0, this.recoil - dt * 5);
    const bob = Math.sin(p.walkPhase) * 0.012 * Math.min(1, Math.hypot(p.vel.x, p.vel.z) / 3);
    const g = this.vmGuns[gun];
    this.ads = (this.ads || 0) + ((p.input.aim ? 1 : 0) - (this.ads || 0)) * Math.min(1, dt * 12);
    const a = this.ads;
    g.visible = g.visible && !this.scoped;
    if (gun === 'cutlass') {
      // a slash from upper right down to the left
      this.slash = Math.max(0, (this.slash || 0) - dt * 3.2);
      const k = this.slash > 0 ? 1 - this.slash : 1, sw = Math.sin(Math.min(1, k) * Math.PI);
      g.position.set(0.26 - sw * 0.3, -0.24 + bob + sw * 0.05, -0.5 - sw * 0.1);
      g.rotation.set(0.5 - sw * 1.4, 0.25 + sw * 0.9, -0.4 + sw * 1.2);
      return;
    }
    g.position.set(0.24 * (1 - a), -0.25 + 0.14 * a + bob * (1 - a) - this.recoil * 0.03, -0.55 + this.recoil * 0.12);
    g.rotation.set(this.recoil * 0.25, 0.04, 0);
    if (gun === 'hook') g.userData.claw.visible = p.hooks > 0;
  }

  // footsteps: hollow on deck, dull in the hold, creaky on the stairs; quiet when crouching, louder when running
  footsteps(dt) {
    const m = this.match, cam = W.camera.position;
    this.stepPhase ||= new Map();
    for (const q of m.pirates) {
      if (!q.alive || q.flying || q.manning || q.inPC || q.inNest || q.zip || q.zipping || !q.onGround) continue;
      const speed = Math.hypot(q.vel.x, q.vel.z);
      if (speed < 0.6) continue;
      const step = Math.floor(q.walkPhase / Math.PI), last = this.stepPhase.get(q.id);
      this.stepPhase.set(q.id, step);
      if (last === undefined || step === last) continue;
      const wp = q.ship.toWorld(q.pos.clone());
      if (wp.distanceTo(cam) > 22) continue;
      const g = q.ship.grid, h = g.spec.hatch, [i, , k] = g.toCell(q.pos.x, q.pos.y - 0.1, q.pos.z);
      const onStairs = i >= h.i0 && i <= h.i1 && k >= h.k0 && k <= h.k1 && q.pos.y < (C.DECK_J + 1) * C.CELL - 0.2 && q.pos.y > C.CELL + 0.2;
      const kind = onStairs ? 'stairs' : q.pos.y < C.CELL + 0.6 ? 'hold' : 'deck';
      const vol = (q.crouch ? 0.35 : speed > 5.5 ? 1.4 : 1) * (q === this.local ? 0.6 : 1);
      audio.step(wp, kind, vol);
    }
  }

  // ---------- events: effects, sounds, kill feed ----------
  handleEvents() {
    const m = this.match, p = this.local, fx = this.fx;
    const name = id => { const q = m.pirates[id]; return q ? `<span style="color:${this.colors[q.home.id]}">${q.isLocal ? 'You' : q.name}</span>` : ''; };
    const camPos = W.camera.position;
    for (const e of m.events) {
      if (this.tutorial) this.tutorial.event(e);
      switch (e.type) {
        case 'fire': fx.muzzle(e.pos, e.dir); audio.boom(e.pos); if (e.pos.distanceTo(camPos) < 10) this.shake = Math.max(this.shake, 0.25); break;
        case 'impact':
          if (p && e.by === p.id && e.ship !== p.home.id) this.cannonHit(m.ships[e.ship], e.broken.length);
          fx.impact(e.pos, e.kind); if (e.kind === 'shock') audio.boom(e.pos); else audio.crack(e.pos, true);
          // a ball that lands on a cannon or the player cannon rings like iron
          { const s = m.ships[e.ship]; if (s && s.gear.some(gr => (gr.kind === 'cannon' || gr.kind === 'pcannon') && s.toWorld(gr.pos.clone()).distanceTo(e.pos) < 1.8)) audio.clang(e.pos); } if (e.pos.distanceTo(camPos) < 12) this.shake = Math.max(this.shake, 0.4 * (1 - e.pos.distanceTo(camPos) / 12)); break;
        case 'splash': fx.splash(e.pos, e.big); if (e.big) audio.splash(e.pos, true); break;
        case 'gunshot': {
          fx.gunSmoke(this.muzzleOf(e), e.dir); fx.bulletHit(e.to); audio.gun(e.from, e.gun); if (p && e.id === p.id) this.recoil = 1;
          // a miss that comes down in the sea: a little plip and splash where it lands
          if (e.dir.y < -0.01) {
            const tSea = (e.from.y - 0.2) / -e.dir.y;
            if (tSea < e.from.distanceTo(e.to) - 0.3) { const at = e.from.clone().addScaledVector(e.dir, tSea); fx.splash(at, false); audio.splash(at, false); }
          }
          break;
        }
        case 'chip': fx.chip(e.pos); audio.knock(e.pos); break;
        case 'swing': { const q = m.pirates[e.id]; if (q) { q.swingT = 0.3; audio.whoosh(q.ship.toWorld(q.pos.clone())); } if (p && e.id === p.id) this.slash = 1; break; }
        case 'hookShot': audio.gun(e.from, 'flintlock'); fx.gunSmoke(e.from, e.to.clone().sub(e.from).normalize()); break;
        case 'hookMiss': fx.chip(e.pos); if (p && e.id === p.id) this.toast("The hook didn't catch on anything. Aim at another ship's deck or hull."); break;
        case 'rope': audio.twang(e.pos); audio.knock(e.pos); if (p && e.id === p.id) this.toast('Rope fixed! Stand at either end and press E to zip across.'); break;
        case 'ropeCut': audio.twang(e.pos, true); if (p && e.by === p.id) this.toast('You cut the rope!'); break;
        case 'zip': { const q = m.pirates[e.id]; if (q) audio.whoosh(q.ship.toWorld(q.pos.clone())); break; }
        case 'hit': fx.redPixels(e.pos, 8); audio.thud(e.pos); if (p && e.by === p.id) this.hitmark(); break;
        case 'down':
          fx.redPixels(e.pos, 22, true);
          if (e.cause === 'sea') this.sharks.rush(e.pos);
          if (e.cause === 'slashed' && e.by != null) this.addFeed(`${name(e.by)} cut down ${name(e.id)}`);
          else if (e.by != null) this.addFeed(`${name(e.by)} ${e.cause === 'sea' ? 'knocked' : e.cause === 'shot' ? 'shot' : 'blew up'} ${name(e.id)}${e.cause === 'sea' ? ' overboard' : ''}`);
          else if (e.cause === 'sea') this.addFeed(`${name(e.id)} fell in the sea`);
          if (p && e.id === p.id) {
            this.shake = 0.3;
            if (e.by != null && !e.out) {
              // step back and up from where you fell, away from whoever got you
              const q = m.pirates[e.by];
              const at = q.flying ? q.flyPos : q.ship.toWorld(new THREE.Vector3(q.pos.x, q.pos.y + 1.1, q.pos.z));
              const away = e.pos.clone().sub(at).setY(0).normalize();
              const from = e.pos.clone().addScaledVector(away, 2.2).add(new THREE.Vector3(0, 1.3, 0));
              if (from.y < 2.5) from.y = 2.5;
              this.killCam = { by: e.by, t: 0, from, at: e.pos.clone(), quat: W.camera.quaternion.clone(), fov: 0 };
            }
          }
          break;
        case 'kegLit': audio.hiss(e.pos, 1.2); if (p && e.ship === p.home.id && e.home !== p.home.id) this.toast('Keg lit on your ship!'); if (p && e.id === p.id) this.toast('Fuse lit! Run!'); break;
        case 'kegDefused': audio.click(); this.addFeed(`${name(e.id)} defused a keg`); break;
        case 'kegBoom': fx.kegBoom(e.pos); audio.bigBoom(e.pos); this.shake = Math.max(this.shake, Math.max(0.2, 1.2 - e.pos.distanceTo(camPos) / 30)); this.addFeed(`${m.ships[e.home].name}'s keg blew up on ${m.ships[e.ship].name}!`); break;
        case 'kegLost': this.addFeed(`${m.ships[e.ship].name}'s keg sank`); break;
        case 'launch': fx.muzzle(e.pos, e.dir); audio.boom(e.pos); if (p && e.id !== p.id) this.addFeed(`${name(e.id)} launched across!`); break;
        case 'land': if (p && e.id === p.id) this.toast(`Landed on ${m.ships[e.ship].name}!`); break;
        case 'gearBroken': fx.impact(e.pos); if (e.kind === 'platform' && p && e.ship === p.home.id) this.toast('A respawn platform is smashed!'); if (e.kind === 'pcannon' || e.kind === 'rack' || e.kind === 'mast') this.addFeed(`${m.ships[e.ship].name} lost their ${{ pcannon: 'player cannon', rack: 'weapon rack', mast: e.n === 0 ? "crow's nest" : 'back mast' }[e.kind]}`); break;
        case 'grab': audio.knock(e.pos); break;
        case 'plank': audio.knock(e.pos); fx.dust(e.pos); break;
        case 'repair': audio.knock(e.pos); fx.dust(e.pos); if (p && e.id === p.id) this.toast('Patched up!'); break;
        case 'rack': if (p && e.id === p.id) this.toast(`Picked up the ${C.GUNS[e.gun].name}`); break;
        case 'denied': if (p && e.id === p.id) this.toast(e.why === 'nest' ? "Someone's already in the crow's nest" : e.why === 'hooks' ? "You've used both grappling hooks this game" : e.why === 'empty' ? 'That barrel is empty. It refills slowly' : e.why === 'bomb' ? 'No bomb left. You get a new one each life' : 'The player cannon is still cooling down'); break;
        case 'shipOut': this.addFeed(`<b>${m.ships[e.ship].name} is out!</b>`); audio.bell(2); if (p && e.ship === p.home.id) this.toast(e.why === 'wrecked' ? 'Your ship is wrecked!' : 'Your crew is out!'); break;
        case 'start': audio.bell(3); this.big('Fire!', 1.2); break;
        case 'lastPirate': {
          const q = m.pirates[e.id];
          if (!q) break;
          audio.bell(2);
          this.big(q === p ? "You're the last one left!" : 'Last pirate standing!', 2.4);
          this.toast(q === p ? `Hold out for ${q.home.name}!` : `${q.name} is all that's left of ${q.home.name}'s crew`);
          // anyone watching gets swung round to see them
          if (this.canWatch()) { this.watch = q.id; this.watchPos = null; }
          break;
        }
        case 'emote': {
          const q = m.pirates[e.id];
          if (!q || !EMOTE_WORDS[e.kind]) break;
          q.emoteKind = e.kind; q.emoteAt = performance.now() / 1000;
          // only people who can see it hear about it: your own emote, or anyone within shouting distance
          const seen = p && (q === p || (q.alive && q.ship.toWorld(q.pos.clone()).distanceTo(camPos) < 40));
          if (seen) this.addFeed(`<span style="color:${this.colors[q.home.id]}">${q.name}</span> ${EMOTE_WORDS[e.kind]}`);
          break;
        }
        case 'chat': {
          const q = m.pirates[e.id];
          if (!q) break;
          this.addFeed(`<span style="color:${this.colors[q.home.id]}">${q.name}:</span> ${C.CHAT[e.n]}`);
          audio.click();
          break;
        }
        case 'bombThrow': audio.whoosh(e.pos); break;
        case 'bombLand': audio.thud(e.pos); break;
        case 'bombBoom':
          fx.impact(e.pos); audio.boom(e.pos);
          if (p && e.by === p.id && e.ship >= 0 && e.ship !== p.home.id && e.broken.length) this.cannonHit(m.ships[e.ship], e.broken.length);
          break;
        case 'ammo': if (p && e.id === p.id) audio.click(); break;
        case 'nightfall': { const msg = m.mode === 'deathmatch' ? 'Night falls! Cannons reload twice as fast' : 'Night falls! Cannons reload twice as fast, and battered ships start to sink'; this.addFeed(`<b>${msg}</b>`); this.toast(msg); audio.bell(1); break; }
        case 'weather':
          if (e.kind === 'fog') this.toast('A thick fog is rolling in…');
          else if (e.kind === 'rain') this.toast('Rain! Here comes a squall.');
          else this.toast(e.was === 'fog' ? 'The fog is lifting.' : 'The rain is easing off.');
          break;
        case 'warmupOver': audio.bell(1); this.big('Warm-up over!', 1.6); this.toast('Ships repaired and scores reset. The real match starts now.'); break;
        case 'over': audio.bell(1); break;
      }
    }
  }
  // where a gun's muzzle is right now, so smoke comes out of the barrel
  muzzleOf(e) {
    const p = this.local, out = new THREE.Vector3();
    W.camera.updateMatrixWorld();
    if (p && e.id === p.id && this.firstPerson() && !this.scoped) {
      const tip = this.vmGuns[e.gun].userData.tip;
      if (tip) return tip.getWorldPosition(out);
    }
    const v = this.pirates.views[e.id];
    const tip = v && v.guns[e.gun] && v.guns[e.gun].userData.tip;
    if (tip && v.g.visible) { v.g.updateMatrixWorld(); return tip.getWorldPosition(out); }
    return out.copy(e.from).addScaledVector(e.dir, 0.9).add(new THREE.Vector3(0, -0.15, 0));
  }

  // ---------- quick chat wheel: hold V, move the mouse towards a line, let go ----------
  openChat() {
    this.chat = { x: 0, y: 0, pick: -1 };
    const n = C.CHAT.length;
    $('chatWheel').innerHTML = C.CHAT.map((line, i) => {
      const a = i / n * Math.PI * 2 - Math.PI / 2;
      return `<div class="cw" style="left:${50 + Math.cos(a) * 38}%;top:${50 + Math.sin(a) * 38}%">${line}</div>`;
    }).join('') + '<div class="cwHint">Move the mouse to pick, let go of <kbd>V</kbd> to say it</div>';
    $('chatWheel').classList.remove('hidden');
  }
  chatMove(dx, dy) {
    const c = this.chat; c.x += dx; c.y += dy;
    const d = Math.hypot(c.x, c.y);
    if (d > 160) { c.x *= 160 / d; c.y *= 160 / d; }
    const n = C.CHAT.length;
    c.pick = d < 30 ? -1 : ((Math.round((Math.atan2(c.y, c.x) + Math.PI / 2) / (Math.PI * 2) * n) % n) + n) % n;
    $('chatWheel').querySelectorAll('.cw').forEach((el, i) => el.classList.toggle('on', i === c.pick));
  }
  // shop trails: coloured puffs behind pirates flying from the player cannon or riding a zipline
  trails(dt) {
    for (const q of this.match.pirates) {
      const cols = q.cosmetics && TRAIL_COLORS[q.cosmetics.trail];
      if (!cols || !q.alive || !(q.flying || q.zip || q.zipping)) continue;
      if (Math.random() > dt * 40) continue;
      const at = q.flying ? q.flyPos.clone() : q.ship.toWorld(q.pos.clone()).add(new THREE.Vector3(0, 0.9, 0));
      at.x += (Math.random() - 0.5) * 0.3; at.y += (Math.random() - 0.5) * 0.3; at.z += (Math.random() - 0.5) * 0.3;
      this.fx.puff(at, { size: 0.14, grow: 1.4, life: 0.9, color: cols[(Math.random() * cols.length) | 0], opacity: 0.9, vel: new THREE.Vector3(0, 0.3, 0), grav: 0 });
    }
  }

  doEmote() {
    if (this.net && this.net.role === 'client') this.net.emote();
    else this.match.emote(this.local);
  }

  closeChat(send) {
    if (!this.chat) return;
    const n = this.chat.pick;
    this.chat = null; $('chatWheel').classList.add('hidden');
    if (!send || n < 0 || !this.local) return;
    if (this.net && this.net.role === 'client') this.net.say(n);
    else this.match.say(this.local, n);
  }

  addFeed(html) {
    this.feed.unshift({ html, t: 6 });
    this.feed = this.feed.slice(0, 5);
    $('feed').innerHTML = this.feed.map(f => `<div>${f.html}</div>`).join('');
  }
  finishTutorial() {
    account.tutorialDone = true; A.saveAccount(account);
    endGame(false);
  }
  toast(text) { const el = $('toast'); el.textContent = text; el.style.opacity = 1; clearTimeout(this.toastT); this.toastT = setTimeout(() => { el.style.opacity = 0; }, 1800); }
  big(text, secs) { const el = $('big'); el.textContent = text; clearTimeout(this.bigT); this.bigT = setTimeout(() => { el.textContent = ''; }, secs * 1000); }
  // your cannonball landed on another ship
  cannonHit(ship, broke) {
    audio.hitConfirm();
    const el = $('cannonHit');
    el.innerHTML = `Hit <span style="color:${this.colors[ship.id]}">${ship.name}</span>${broke ? ` <small>${broke} block${broke === 1 ? '' : 's'} smashed</small>` : ''}`;
    this.hitAt = performance.now();
    this.hitmark();
  }
  hitmark() { const el = $('cross'); el.classList.add('hitmark'); clearTimeout(this.hmT); this.hmT = setTimeout(() => el.classList.remove('hitmark'), 150); }

  // ---------- HUD ----------
  buildShipTop() {
    const m = this.match, n = m.n, mini = n > 2, home = this.local ? this.local.home : null;
    const board = s => `<div class="board nail sb${mini ? ' mini' : ''}${home === s ? ' mine' : ''}" data-ship="${s.id}"><div class="row"><span>${s.name}${home === s && !mini ? '<span class="you">YOU</span>' : ''}</span><span class="pct"></span></div><div class="hb"><i style="background:${this.colors[s.id]}"></i><span class="mark"></span></div><div class="plats"></div></div>`;
    const half = n / 2;
    $('shipTop').innerHTML = m.ships.slice(0, half).map(board).join('') + '<div class="board tclock"><div class="t" id="clock">10:00</div><small id="clockLbl">left</small><small id="goalLbl" class="goal"></small></div>' + m.ships.slice(half).map(board).join('');
  }

  updateHud() {
    const m = this.match, p = this.local;
    // under the clock: the fleets in team games, and the knockout race in deathmatch
    const goal = $('goalLbl');
    if (goal) {
      let g = '';
      if (m.mode === 'deathmatch') {
        const sc = m.dmScores();
        g = m.teams ? `${C.TEAM_NAMES[0]} ${sc.find(x => x.key === 0)?.ko || 0} : ${sc.find(x => x.key === 1)?.ko || 0} ${C.TEAM_NAMES[1]}<br>first to ${m.dmTarget()}` : `first to ${m.dmTarget()} knockouts`;
      } else if (m.teams) g = `${C.TEAM_NAMES[0]} &#9664; &#9654; ${C.TEAM_NAMES[1]}`;
      if (goal.innerHTML !== g) goal.innerHTML = g;
    }
    // ship boards
    for (const el of document.querySelectorAll('.sb')) {
      const s = m.ships[Number(el.dataset.ship)];
      el.classList.toggle('out', s.out);
      el.querySelector('.pct').textContent = s.out ? 'OUT' : Math.round(s.health * 100) + '%';
      el.querySelector('.hb i').style.width = (s.health * 100) + '%';
      const sink = m.sinkAt(), line = el.querySelector('.hb b') || el.querySelector('.hb').appendChild(document.createElement('b'));
      line.style.left = (sink * 100) + '%'; line.style.display = sink > C.OUT_AT + 0.005 && !s.out && m.mode !== 'deathmatch' ? '' : 'none';
      const left = s.intactPlatforms().length;
      if (m.mode === 'deathmatch') {
        const ko = m.pirates.filter(q => q.home === s).reduce((a, q) => a + q.stats.knockouts, 0);
        el.querySelector('.plats').innerHTML = `<span>${ko} knockout${ko === 1 ? '' : 's'}</span>`;
        continue;
      }
      el.querySelector('.plats').innerHTML = [0, 1, 2, 3].map(i => `<span class="plat${i < left ? '' : ' gone'}"></span>`).join('') + (m.n === 2 ? `<span style="margin-left:6px">${left} respawn${left === 1 ? '' : 's'} left</span>` : '');
    }
    const left = m.endless ? 0 : Math.max(0, C.MATCH_TIME - m.time);
    $('clock').textContent = m.endless ? '–' : m.state === 'warmup' ? `0:${String(Math.ceil(m.warmup)).padStart(2, '0')}` : m.state === 'countdown' ? Math.ceil(m.countdown) : `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    if (m.state === 'countdown' && m.countdown < 3.4) $('big').textContent = Math.ceil(m.countdown);
    const lbl = m.state === 'warmup' ? 'warm-up' : 'left';
    if ($('clockLbl').textContent !== lbl) $('clockLbl').textContent = lbl;
    for (const f of this.feed) f.t -= 0.1;
    if (this.feed.length && this.feed[this.feed.length - 1].t <= 0) { this.feed.pop(); $('feed').innerHTML = this.feed.map(f => `<div>${f.html}</div>`).join(''); }
    const hasLocal = !!p;
    for (const id of ['meBoard', 'pcBoard', 'plankBoard', 'gun1', 'gun2', 'cross']) $(id).style.display = hasLocal ? '' : 'none';
    if (!p) { $('prompt').innerHTML = this.spectateLine(); $('dead').classList.add('hidden'); return; }
    // me
    $('meNm').textContent = p.name;
    $('meHp').textContent = p.alive ? Math.max(0, Math.round(p.health)) : 0;
    $('meHpBar').style.width = Math.max(0, p.alive ? p.health : 0) + '%';
    $('meHpBar').style.background = 'linear-gradient(#e0574a,#a8261c)';
    const crew = m.pirates.filter(q => q.home === p.home);
    $('crewDots').innerHTML = 'Crew ' + crew.map(q => `<span class="dot${q.out ? ' out' : q.alive ? '' : ' down'}" style="background:${this.colors[p.home.id]}"></span>`).join('');
    // kit
    const pc = p.ship.pcannon;
    $('pcBoard').innerHTML = pc.broken ? 'Player cannon <b>smashed</b>' : pc.cooldown > 0 ? `Player cannon <b>${Math.ceil(pc.cooldown)}s</b>` : 'Player cannon <b>ready</b>';
    $('plankBoard').innerHTML = `<span class="ic">${[0, 1, 2, 3].map(i => `<i class="${i < p.planks ? '' : 'empty'}"></i>`).join('')}</span><span class="nm">${p.planks} / ${C.PLANK_CARRY} planks</span><kbd>R</kbd>`;
    const g1 = C.GUNS[p.primary], g2 = C.GUNS.flintlock;
    const rl = id => 1 - p.reload[id] / C.GUNS[id].reload;
    $('gun1').className = 'board gun' + (p.slot === 'primary' ? ' on' : '');
    $('gun1').innerHTML = `<div class="k">1 &middot; main gun</div><div class="nm">${g1.name}</div><div class="rl"><i style="width:${rl(p.primary) * 100}%;background:${rl(p.primary) >= 1 ? '#4f9a3a' : '#c9962a'}"></i></div>`;
    $('gun2').className = 'board gun' + (p.slot === 'secondary' ? ' on' : '');
    $('gun2').innerHTML = `<div class="k">2 &middot; sidearm</div><div class="nm">${g2.name}</div><div class="rl"><i style="width:${rl('flintlock') * 100}%;background:${rl('flintlock') >= 1 ? '#4f9a3a' : '#c9962a'}"></i></div>`;
    $('gun3').className = 'board gun small' + (p.slot === 'cutlass' ? ' on' : '');
    $('gun3').innerHTML = `<div class="k">3</div><div class="nm">Cutlass</div>`;
    $('gun4').className = 'board gun small' + (p.slot === 'hook' ? ' on' : '') + (p.hooks > 0 ? '' : ' spent');
    $('gun4').innerHTML = `<div class="k">4 &middot; ${p.hooks} left</div><div class="nm">Hook</div>`;
    $('gun5').className = 'board gun small' + (p.bombs > 0 ? '' : ' spent');
    $('gun5').innerHTML = `<div class="k">G &middot; ${p.bombs} left</div><div class="nm">Bomb</div>`;
    // knocked out: hide the kit boards so the panel isn't sitting on top of them
    for (const el of [$('pcBoard'), $('plankBoard'), document.querySelector('#hud .guns')]) if (el) el.style.visibility = p.alive ? '' : 'hidden';
    const dead = $('dead');
    if (!p.alive && m.state !== 'over') {
      dead.classList.remove('hidden');
      if (p.out) {
        $('deadTitle').textContent = 'Out!';
        $('deadWhy').textContent = p.home.out ? `${p.home.name} is out of the game.` : 'Your respawn platforms are all smashed.';
        $('deadCount').innerHTML = this.spectateLine();
      } else {
        $('deadTitle').textContent = 'Knocked out!';
        const by = this.killCam ? m.pirates[this.killCam.by] : null;
        $('deadWhy').innerHTML = by ? `by <span style="color:${this.colors[by.home.id]}">${by.name}</span> of ${by.home.name}` : '';
        $('deadCount').textContent = `Back on a respawn platform in ${Math.ceil(p.respawnT)}…`;
      }
    } else dead.classList.add('hidden');
    $('lockHint').classList.toggle('hidden', locked || m.state === 'over' || !p.alive);
    $('prompt').innerHTML = this.promptLine();
  }

  spectateLine() { const w = this.watchTarget(); return (w ? `Watching ${w.name} of ${w.home.name}` : 'Watching the battle') + ' &nbsp; <kbd>&larr;</kbd> <kbd>&rarr;</kbd> switch &nbsp; <kbd>Space</kbd> whole battle'; }

  // when you're out (or just watching), pick who the camera follows: -1 means the whole battle
  canWatch() { const p = this.local; return !p || p.out || this.match.state === 'over'; }
  watchTarget() {
    if (!this.canWatch() || this.watch == null || this.watch < 0) return null;
    let q = this.match.pirates[this.watch];
    // whoever we were following got knocked out: move on to the next pirate still standing
    if (!q || !q.alive) { this.cycleWatch(1); q = this.match.pirates[this.watch]; }
    return q && q.alive ? q : null;
  }
  cycleWatch(dir) {
    const alive = this.match.pirates.filter(q => q.alive && !q.absent);
    if (!alive.length) { this.watch = -1; return; }
    const i = alive.findIndex(q => q.id === this.watch);
    const n = i < 0 ? (dir > 0 ? 0 : alive.length - 1) : (i + dir + alive.length) % alive.length;
    this.watch = alive[n].id; this.watchPos = null;
  }

  promptLine() {
    const m = this.match, p = this.local;
    if (!p.alive || m.state === 'over') return '';
    if (p.flying) return 'Wheee!';
    if (p.manning) {
      const c = p.manning;
      const ammo = C.AMMO.map((a, n) => `<span class="ammo${(c.ammo || 'round') === a ? ' on' : ''}"><kbd>${n + 1}</kbd> ${C.AMMO_INFO[a].name}</span>`).join(' ');
      return (c.reload > 0 ? `Reloading… ${c.reload.toFixed(1)}s &nbsp; <kbd>E</kbd> let go` : 'Click to fire &nbsp; <kbd>E</kbd> let go') + `<br>${ammo}`;
    }
    if (p.inPC) return `Aim, then click to launch yourself${p.keg ? ' and the keg' : ''} &nbsp; <kbd>E</kbd> climb out`;
    if (p.inNest) return '<kbd>E</kbd> climb down';
    // a lit keg right here?
    for (const s of m.ships) {
      const k = s.keg;
      if (k.state === 'lit' && k.ship === p.ship && Math.hypot(k.pos.x - p.pos.x, k.pos.z - p.pos.z) < 1.7 && Math.abs(k.pos.y - p.pos.y) < 1.3) return `Hold <kbd>F</kbd> to defuse: stand still! (${Math.max(0, k.fuse).toFixed(1)}s)`;
    }
    const tgt = m.useTarget(p);
    const plank = p.planks > 0 ? (m.crackedTarget(p) >= 0 ? ' &nbsp; <kbd>R</kbd> fix this cracked block' : ' &nbsp; <kbd>R</kbd> put down a plank') : '';
    if (p.keg) return (tgt && tgt.kind === 'pcannonKeg' ? '<kbd>E</kbd> climb into the player cannon with the keg' : '<kbd>F</kbd> light the keg &nbsp; <kbd>E</kbd> put it down');
    if (!tgt) return plank.replace(' &nbsp; ', '');
    const t = tgt.thing;
    const lines = {
      cannon: () => '<kbd>E</kbd> man the cannon',
      pcannon: () => t.cooldown > 0 ? `Player cannon cooling down (${Math.ceil(t.cooldown)}s)` : '<kbd>E</kbd> climb into the player cannon',
      barrel: () => p.planks >= C.PLANK_CARRY ? 'Your arms are full of planks' : t.stock <= 0 ? 'Empty: it refills slowly' : `<kbd>E</kbd> grab planks (${t.stock} left)`,
      rack: () => `<kbd>E</kbd> swap to the ${C.GUNS[p.primary === 'musket' ? 'blunderbuss' : 'musket'].name}`,
      mast: () => "<kbd>E</kbd> climb the crow's nest",
      keg: () => t.home === p.home ? '<kbd>E</kbd> pick up your keg' : `<kbd>E</kbd> pick up ${t.home.name}'s keg`,
      ropeA: () => '<kbd>E</kbd> zip across the rope' + (p.slot === 'cutlass' ? ' &nbsp; <kbd>Click</kbd> cut it' : ''),
      ropeB: () => '<kbd>E</kbd> zip across the rope' + (p.slot === 'cutlass' ? ' &nbsp; <kbd>Click</kbd> cut it' : ''),
    };
    const line = lines[tgt.kind] ? lines[tgt.kind]() : '';
    return line + plank;
  }

  updateLiveHud(t) {
    const m = this.match, p = this.local;
    // cannon hit text: pops in, holds, drifts up and fades
    const ch = $('cannonHit'), age = this.hitAt ? (performance.now() - this.hitAt) / 1000 : 9;
    if (age < 1.3) {
      const a = age < 0.12 ? age / 0.12 : age > 0.95 ? 1 - (age - 0.95) / 0.35 : 1;
      const sc = age < 0.12 ? 0.9 + age : age < 0.25 ? 1.02 - (age - 0.12) * 0.15 : 1;
      ch.style.opacity = a; ch.style.transform = `translate(-50%, ${-Math.max(0, age - 0.95) * 30}px) scale(${sc})`;
    } else if (ch.style.opacity !== '0') ch.style.opacity = 0;
    // keg warning: a lit keg on your own ship
    const lit = p ? m.ships.map(s => s.keg).find(k => k.state === 'lit' && k.ship === p.home) : null;
    $('vignette').style.opacity = lit && m.state === 'play' ? (0.55 + Math.sin(t * 8) * 0.35) : 0;
    const al = $('kegAlert');
    if (lit && m.state === 'play') { al.classList.remove('hidden'); al.innerHTML = `Keg lit on your ship! <small>Find it and hold <kbd>F</kbd> next to it &middot; ${Math.max(0, lit.fuse).toFixed(1)}s</small>`; }
    else al.classList.add('hidden');
    const hb = $('holdBar');
    if (p && p.defuseT > 0) { hb.style.display = 'block'; hb.firstElementChild.style.width = (p.defuseT / C.KEG_DEFUSE * 100) + '%'; } else hb.style.display = 'none';
    $('cross').style.display = p && this.firstPerson() ? '' : 'none';
  }

  drawBoard() {
    const m = this.match;
    $('board').innerHTML = m.ships.map(s => {
      const crew = m.pirates.filter(q => q.home === s);
      return `<div><h4 style="color:${this.colors[s.id]}">${s.name} ${s.out ? '(out)' : Math.round(s.health * 100) + '%'}</h4><table><tr><th>Pirate</th><th>KOs</th><th>Planks</th></tr>${crew.map(q => `<tr class="${q.isLocal ? 'you-row' : ''}"><td>${q.name}${q.out ? ' (out)' : ''}</td><td>${q.stats.knockouts}</td><td>${q.stats.planks}</td></tr>`).join('')}</table></div>`;
    }).join('');
  }

  showResults() {
    this.resultsShown = true;
    const m = this.match, p = this.local;
    if (document.pointerLockElement) document.exitPointerLock();
    const won = p && m.winner && m.friends(m.winner, p.home);
    const wname = m.winner ? (m.teams ? `The ${C.TEAM_NAMES[m.winner.team]}` : m.winner.name) : '';
    $('resTitle').textContent = !p ? (m.winner ? `${wname} win${m.teams ? '' : 's'}!` : 'Nobody wins!') : won ? 'Victory!' : m.winner ? `${wname} win${m.teams ? '' : 's'}` : 'Nobody wins';
    $('resTitle').className = won ? 'win' : p ? 'lose' : '';
    $('resWhy').textContent = (m.mode === 'deathmatch' ? { kills: `First ${m.teams ? 'fleet' : 'crew'} to ${m.dmTarget()} knockouts.`, time: 'Time ran out: most knockouts wins.' } : m.teams ? { last: 'Last fleet afloat.', time: 'Time ran out: the fleet with the most ship left wins.' } : { last: 'Last ship afloat.', time: 'Time ran out: the healthiest ship wins.' })[m.why] || (m.why === 'none' ? 'Every ship went down.' : '');
    if (p) {
      const st = p.stats, R = C.REWARDS;
      const parts = [['for playing', R.played], ['for winning', won ? R.win : 0], [`${st.knockouts} knockouts`, st.knockouts * R.knockout], [`${st.blocks} blocks smashed`, Math.floor(st.blocks / R.blockPer)], [`${st.planks} planks`, st.planks * R.plank], [`${st.kegs} keg${st.kegs === 1 ? '' : 's'} blown`, st.kegs * R.keg]].filter(x => x[1] > 0);
      const total = parts.reduce((a, x) => a + x[1], 0);
      account.doubloons += total;
      account.stats.matches++; if (won) account.stats.wins++;
      account.stats.knockouts += st.knockouts; account.stats.planks += st.planks; account.stats.kegs += st.kegs;
      // challenges: a clean win means none of your crew's respawn platforms were smashed (Deathmatch platforms
      // can't be smashed, so it doesn't count there)
      const cleanWin = won && m.mode !== 'deathmatch' && p.home.platforms.every(pl => !pl.broken) ? 1 : 0;
      const finished = m.endless ? [] : CH.addMatch(account, { ...st, win: won ? 1 : 0, cleanWin });
      const bonus = finished.reduce((a, c) => a + c.pay, 0);
      // levels: every doubloon earned in a match is a point of experience
      const before = CH.levelOf(account.xp || 0);
      account.xp = (account.xp || 0) + total;
      const after = CH.levelOf(account.xp);
      const levelPay = (after.level - before.level) * CH.LEVEL_PAY;
      account.doubloons += bonus + levelPay;
      A.saveAccount(account);
      $('resCoins').innerHTML = `<span class="coin"></span> +${total} doubloons <small>(${parts.map(x => `${x[0]} ${x[1]}`).join(' · ')})</small>`;
      $('resExtra').innerHTML = finished.map(c => `<div class="chaldone">Challenge done: ${c.text} <b>+${c.pay}</b></div>`).join('')
        + (levelPay ? `<div class="chaldone lvl">Level up! You're level ${after.level} <b>+${levelPay}</b></div>` : '')
        + `<div class="lvlbar"><span>Level ${after.level}</span><i><b style="width:${Math.round(after.into / after.need * 100)}%"></b></i><small>${after.into} / ${after.need}</small></div>`;
    } else { $('resCoins').innerHTML = ''; $('resExtra').innerHTML = ''; }
    $('resTable').innerHTML = m.ships.map(s => {
      const crew = m.pirates.filter(q => q.home === s);
      return `<div><h4 style="color:${this.colors[s.id]}">${s.name}${m.teams ? ` <small>${C.TEAM_NAMES[s.team]}</small>` : ''}${m.winner && m.friends(m.winner, s) ? ' (winner)' : ''}</h4><table><tr><th>Pirate</th><th>KOs</th><th>Hits</th><th>Planks</th><th>Kegs</th></tr>${crew.map(q => `<tr class="${q.isLocal ? 'you-row' : ''}"><td>${q.name}</td><td>${q.stats.knockouts}</td><td>${q.stats.hits}</td><td>${q.stats.planks}</td><td>${q.stats.kegs}</td></tr>`).join('')}</table></div>`;
    }).join('');
    show('results');
  }
}

// ---------------- the main loop ----------------
let last = performance.now(), menuT = 0, frames = 0;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (game && current !== 'shop') { try { game.frame(dt); } catch (e) { console.error(e); } }
  else if (current === 'shop' && shopState) shopState.frame(dt);
  else if (menuWorld) {
    menuT += dt;
    const m = menuWorld.m;
    m.t += dt; for (const s of m.ships) s.updateTransform(m.t);
    for (const v of menuWorld.views) v.update(m.t);
    const s = m.ships[0];
    W.camera.position.copy(s.toWorld(new THREE.Vector3(-4.6, 5.9, -3.6)));
    W.camera.lookAt(s.toWorld(new THREE.Vector3(-1.8, 4.6, 1.6)));
    menuWorld.avatar.update(m.t, -1, W.camera.position);
    menuWorld.avatar.views[0].tag.visible = false;
    W.setAtmosphere(null, 0, m.t, W.camera.position, 0.016); audio.setRain(0);
    W.update(m.t, W.camera.position);
  }
  if (current !== 'shop') W.renderer.render(W.scene, W.camera);
  window.__frames = ++frames;
  lastFrameAt = performance.now();
  requestAnimationFrame(loop);
}

// Browsers stop drawing hidden tabs, which used to freeze an online game for everyone when the host
// switched tab or minimised. A timer in a worker keeps ticking in the background, so the host's tab
// keeps running the match (without drawing) until they come back.
let lastFrameAt = performance.now(), lastHiddenTick = 0;
try {
  const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 33);'], { type: 'text/javascript' })));
  ticker.onmessage = () => {
    const now = performance.now();
    if (!game || !net || net.role !== 'host' || current === 'shop') { lastHiddenTick = now; return; }
    if (now - lastFrameAt < 250) { lastHiddenTick = now; return; }   // the normal loop is running
    const dt = Math.min(0.1, (now - (lastHiddenTick || now)) / 1000); lastHiddenTick = now;
    try { game.tick(dt); } catch (e) { console.error(e); }
  };
} catch (e) { /* no workers: the game just pauses while hidden, as before */ }
buildMenuWorld();
applySettings();
show('home');
requestAnimationFrame(loop);

// handy for testing in the browser console
window.__tb = { get game() { return game; }, get net() { return net; }, startGame, show, hostOnline, joinOnline, hostStartMatch, quickPlay };
if (P.has('autostart')) startGame({ ships: Number(P.get('ships') || 2), difficulty: P.get('diff') || 'normal', spectate: P.has('spectate'), tutorial: P.has('tutorial') });
