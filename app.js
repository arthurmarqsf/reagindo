/* Reagindo — app de react ao vivo (PWA, sem build). */
'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const vid = $('#vid'), cam = $('#cam'), cv = $('#cv'), ctx = cv.getContext('2d', { alpha: true, desynchronized: false });
ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
const box = $('#frameBox');

/* ================= estado ================= */
const DEF = {
  layout: 'split', split: 0.42, camTop: true, camSize: 0.38, camShape: 'circle', camX: 0.76, camY: 0.2,
  mirror: true, facing: 'user', fill: false, vol: 1, duck: true, badge: true, autoClear: true,
  zoom: 1, offX: 0, offY: 0, camZoom: 1, camOffX: 0, camOffY: 0, ytVertical: false, fone: false, sfxVol: 0.8, tbCollapsed: false,
  countdown: true, wmOn: true, wmText: '', res: '720', camBg: 'normal', bgColor: '#00b140', light: 0, smooth: 0, bw: false, captions: false,
  tickerOn: false, tickerTag: 'LANCE', tickerText: '', endQ: 'Foi pênalti? Comenta aí!', autoNext: true, drawClear: true, penColor: '#ffd60a', penTool: 'arrow',
};
const S = Object.assign({}, DEF, load());
const R = { source: null, paused: true, bubble: '', moments: [], recording: false, particles: [], talking: 0,
  yt: null, ytReady: false, recStart: 0, strokes: [], punch: 0, replayEnd: null, unlocking: false };
function load() { try { return JSON.parse(localStorage.getItem('reagindo2') || '{}'); } catch { return {}; } }
function save() { try { localStorage.setItem('reagindo2', JSON.stringify(S)); } catch {} }
const isYT = () => !!R.source && R.source.type === 'yt';
const isImg = () => !!R.source && R.source.type === 'img';
const fmt = (t) => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
function toast(m, ms = 2400) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), ms); }

/* ================= sheets ================= */
function closeSheets() { $$('.sheet').forEach((s) => s.classList.remove('open')); $('#scrim').classList.remove('on'); }
function openSheet(id) { const s = $(id), was = s.classList.contains('open'); closeSheets(); if (!was) { s.classList.add('open'); $('#scrim').classList.add('on'); } }
$('#scrim').addEventListener('click', closeSheets);
$('#mediaBtn').addEventListener('click', () => openSheet('#mediaSheet'));
$('#addMedia').addEventListener('click', () => openSheet('#mediaSheet'));
$('#settingsBtn').addEventListener('click', () => openSheet('#settingsSheet'));
$('#openMoments').addEventListener('click', () => openSheet('#momentsSheet'));
$('#balloonBtn').addEventListener('click', () => { if (!R.paused) pauseMedia(); openSheet('#balloonSheet'); setTimeout(() => $('#commentText').focus(), 300); });
$('#tbReact').addEventListener('click', () => { const on = $('#emojiBar').classList.toggle('hidden'); $('#soundBar').classList.toggle('hidden', on); $('#tbReact').classList.toggle('on', !on); });
$('#tbToggle').addEventListener('click', () => { S.tbCollapsed = !S.tbCollapsed; save(); applyUI(); });

/* ================= mídia ================= */
$('#file').addEventListener('change', (e) => {
  const f = e.target.files[0]; if (!f) return; e.target.value = '';
  setSource({ type: 'file', url: URL.createObjectURL(f), name: f.name });
});
function ytId(u) {
  u = (u || '').trim();
  const m = u.match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/) || u.match(/^([\w-]{11})$/);
  return m ? m[1] : null;
}
$('#ytGo').addEventListener('click', () => {
  const u = $('#ytUrl').value, id = ytId(u);
  if (!id) return toast('Link do YouTube inválido');
  if (/\/shorts\//.test(u)) S.ytVertical = true; else if (/watch|youtu\.be/.test(u)) S.ytVertical = false;
  save(); setSource({ type: 'yt', id });
});
$('#ytUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#ytGo').click(); });
$('#clearMedia').addEventListener('click', () => { setSource(null); closeSheets(); });

function setSource(src) {
  if (R.recording) return toast('Pare a gravação antes de trocar o vídeo');
  ensureAudio();
  pauseMedia();
  if (R.source && R.source.url) URL.revokeObjectURL(R.source.url);
  R.source = src; R.moments = []; renderMoments(); R.bubble = ''; S.zoom = 1; S.offX = 0; S.offY = 0;
  document.body.classList.toggle('yt', isYT());
  if (!src) { vid.removeAttribute('src'); vid.load(); stopYT(); }
  else if (src.type === 'yt') { vid.removeAttribute('src'); vid.load(); resumeYouTubeCamera(); loadYT(src.id); }
  else if (src.type === 'img') { stopYT(); vid.removeAttribute('src'); vid.load(); }
  else { stopYT(); vid.src = src.url; vid.load(); }
  setPaused(true); applyUI(); closeSheets();
  if (src) toast(isYT() ? 'YouTube carregado. Toque no ▶ pra começar' : isImg() ? 'Foto carregada 🖼️ (pinça pra dar zoom)' : 'Vídeo carregado. Toque no ▶ ou no vídeo');
}

/* ================= YouTube ================= */
let ytApi = null;
function ytApiReady() {
  return ytApi || (ytApi = new Promise((res) => {
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(s);
  }));
}
async function loadYT(id) {
  await ytApiReady();
  if (R.yt && R.ytReady) { R.yt.cueVideoById(id); return; }
  R.yt = new YT.Player('yt', {
    videoId: id, width: '100%', height: '100%',
    playerVars: { playsinline: 1, rel: 0, modestbranding: 1, controls: 1, fs: 0, iv_load_policy: 3 },
    events: {
      onReady: () => { R.ytReady = true; },
      onStateChange: (e) => {
        if (!isYT()) return;
        if (e.data === YT.PlayerState.PLAYING) { onPlay(); resumeYouTubeCamera(); }
        else if (e.data === YT.PlayerState.PAUSED) onPause();
        else if (e.data === YT.PlayerState.ENDED) setPaused(true);
      },
      onError: (e) => toast(e.data === 101 || e.data === 150 ? 'Esse vídeo não permite ser incorporado. Tente outro.' : 'Erro no YouTube (' + e.data + ')', 4000),
    },
  });
}
function stopYT() { if (R.yt && R.ytReady) try { R.yt.stopVideo(); } catch {} }

/* ================= reprodução ================= */
const curTime = () => isYT() ? (R.ytReady ? R.yt.getCurrentTime() || 0 : 0) : vid.currentTime || 0;
const duration = () => isYT() ? (R.ytReady ? R.yt.getDuration() || 0 : 0) : (vid.duration || 0);
function seek(t) { t = Math.max(0, Math.min(duration() || 0, t)); if (isYT()) { R.ytReady && R.yt.seekTo(t, true); } else vid.currentTime = t; }
function playMedia() {
  ensureAudio(); if (!R.source) return openSheet('#mediaSheet');
  if (isImg()) return;
  if (isYT()) { resumeYouTubeCamera(); if (R.ytReady) R.yt.playVideo(); setTimeout(() => { if (R.paused && isYT()) toast('Se não começar, toque no vídeo do YouTube'); }, 1500); }
  else vid.play().catch((e) => toast('Não deu play: ' + e.message));
}
function pauseMedia() { if (isYT()) { R.ytReady && R.yt.pauseVideo(); } else if (!vid.paused) vid.pause(); }
function togglePlay() { R.paused ? playMedia() : pauseMedia(); }
function onPlay() { if (R.unlocking) return; setPaused(false); if (S.autoClear) R.bubble = ''; if (S.drawClear && !R.replayEnd) R.strokes = []; }
function onPause() {
  if (R.unlocking) return;
  const t = curTime(), d = duration();
  if (!R.paused && !(d && t >= d - 0.3)) { R.moments.push({ t, text: '' }); renderMoments(); }
  setPaused(true);
}
function setPaused(p) {
  R.paused = p; const b = $('#playBtn');
  b.innerHTML = `<svg><use href="#i-${p ? 'play' : 'pause'}"/></svg>`; b.classList.toggle('paused', p);
}
vid.addEventListener('play', onPlay);
vid.addEventListener('pause', onPause);
vid.addEventListener('ended', () => setPaused(true));
$('#playBtn').addEventListener('click', togglePlay);
const seekBar = $('#seekBar'); let seeking = false;
seekBar.addEventListener('input', () => { seeking = true; $('#tCur').textContent = fmt(seekBar.value / 1000 * duration()); });
seekBar.addEventListener('change', () => { seek(seekBar.value / 1000 * duration()); seeking = false; });
document.addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  if (e.key === 'ArrowLeft') seek(curTime() - 5);
  if (e.key === 'ArrowRight') seek(curTime() + 5);
});

/* balão + momentos */
$('#commentShow').addEventListener('click', () => {
  R.bubble = $('#commentText').value.trim();
  const last = R.moments[R.moments.length - 1];
  if (R.bubble && R.paused && last && Math.abs(last.t - curTime()) < 1.5) { last.text = R.bubble; renderMoments(); }
  $('#commentText').value = ''; $('#commentText').blur(); closeSheets();
});
$('#commentClear').addEventListener('click', () => { R.bubble = ''; closeSheets(); });
function renderMoments() {
  const ol = $('#momentsList'); ol.innerHTML = '';
  R.moments.forEach((m) => {
    const li = document.createElement('li'); li.innerHTML = '<b>' + fmt(m.t) + '</b> ';
    li.append(document.createTextNode(m.text || 'pausa'));
    li.addEventListener('click', () => { seek(m.t); closeSheets(); }); ol.appendChild(li);
  });
}
$('#copyMoments').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(R.moments.map((m) => fmt(m.t) + ' ' + (m.text || 'pausa')).join('\n')); toast('Copiado!'); }
  catch { toast('Não consegui copiar'); }
});

/* ================= ajustes ================= */
const RANGES = ['camSize', 'vol', 'zoom', 'offX', 'offY', 'sfxVol'];
const TOGGLES = ['camTop', 'duck', 'badge', 'fill', 'autoClear', 'ytVertical', 'countdown', 'wmOn', 'drawClear', 'fone'];
RANGES.forEach((k) => $('#' + k).addEventListener('input', (e) => { S[k] = +e.target.value; save(); }));
TOGGLES.forEach((k) => $('#' + k).addEventListener('change', (e) => { S[k] = e.target.checked; save(); if (k === 'fone') restartMic(); }));
$$('[data-layout]').forEach((b) => b.addEventListener('click', () => {
  if (R.recording) return toast('Pare a gravação pra trocar o formato');
  S.layout = b.dataset.layout; save(); applyUI();
}));
$$('#shapeSeg button').forEach((b) => b.addEventListener('click', () => { S.camShape = b.dataset.shape; save(); applyUI(); }));
$('#resetVideo').addEventListener('click', () => { S.zoom = 1; S.offX = 0; S.offY = 0; save(); applyUI(); });
$('#tbFlip').addEventListener('click', async () => {
  S.facing = S.facing === 'user' ? 'environment' : 'user'; S.mirror = S.facing === 'user'; save(); applyUI();
  try { await getCam(); } catch { toast('Não deu pra trocar a câmera'); }
});
function applyUI() {
  RANGES.forEach((k) => { $('#' + k).value = S[k]; });
  TOGGLES.forEach((k) => { $('#' + k).checked = S[k]; });
  if (document.activeElement !== $('#wmText')) $('#wmText').value = S.wmText || '';
  $$('[data-layout]').forEach((b) => b.classList.toggle('on', b.dataset.layout === S.layout));
  $$('#shapeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.shape === S.camShape));
  if (window.syncExtras) syncExtras();
  $('.tbrow').classList.toggle('collapsed', S.tbCollapsed);
  $('#playbar').classList.toggle('hidden', !R.source);
  $('#addMedia').classList.toggle('hidden', !!R.source);
  $('#splitPill').classList.toggle('hidden', S.layout !== 'split');
  $('#ytOnly').classList.toggle('hidden', !isYT());
  sizeFrame();
}

/* ================= câmera + áudio ================= */
let camStream = null, micStream = null;
let ac = null, recDest = null, vidGain = null, sfxGain = null, analyser = null, micData = null, micNode = null;
let cameraRequest = null;
function getCam() {
  if (!cameraRequest) cameraRequest = openCamera().finally(() => { cameraRequest = null; });
  return cameraRequest;
}
/* Câmera + microfone que se recuperam sozinhos.
   No iPhone, quando o player do YouTube (ou uma ligação, Siri, outro app) toma o áudio, o sistema "interrompe" a captura:
   as faixas ficam MUDAS (não terminam), então só checar readyState não basta. Aqui: vigia mute/ended + checagem
   periódica, e pede câmera E microfone de novo (com limite pra não entrar em loop). */
const capHeal = { busy: false, last: 0, tries: [] };
function trackOk(t) { return !!t && t.readyState === 'live' && !t.muted && t.enabled !== false; }
function captureHealthy() {
  const v = camStream && camStream.getVideoTracks()[0], m = micStream && micStream.getAudioTracks()[0];
  return trackOk(v) && trackOk(m) && !cam.paused;
}
async function healCapture(force) {
  if (capHeal.busy || cameraRequest || capHeal.denied) return;
  if (!force && captureHealthy()) return;
  const v = camStream && camStream.getVideoTracks()[0], m = micStream && micStream.getAudioTracks()[0];
  // só a reprodução da câmera parou: basta dar play
  if (!force && trackOk(v) && trackOk(m) && cam.paused) { cam.play().catch(() => {}); return; }
  const now = performance.now();
  if (now - capHeal.last < 2500) return;
  capHeal.tries = capHeal.tries.filter((t) => now - t < 30000);
  if (capHeal.tries.length >= 4) { if (capHeal.tries.length === 4) { capHeal.tries.push(now); toast('O iPhone está bloqueando a câmera/microfone. Toque em ▶ ou na tela pra reativar.', 5000); } return; }
  capHeal.busy = true; capHeal.last = now; capHeal.tries.push(now);
  try {
    if (R.recording && trackOk(v) && !trackOk(m)) await reopenMic(); // gravando: não derruba a câmera, só o mic
    else await openCamera(true);
    if (cam.paused) await cam.play().catch(() => {});
  } catch (e) { console.warn('healCapture', e); if (e && (e.name === 'NotAllowedError' || e.name === 'NotFoundError')) capHeal.denied = true; }
  finally { capHeal.busy = false; }
}
const resumeYouTubeCamera = () => healCapture(false);
function watchTrack(t) {
  if (!t || t._watched) return; t._watched = true;
  t.addEventListener('ended', () => setTimeout(() => healCapture(false), 300));
  t.addEventListener('mute', () => setTimeout(() => { if (t.muted) healCapture(false); }, 900));
}
async function reopenMic() {
  const s = await navigator.mediaDevices.getUserMedia({ audio: micConstraints() });
  setMic(new MediaStream(s.getAudioTracks()));
}
function setMic(ms) {
  if (micNode) { try { micNode.disconnect(); } catch {} micNode = null; }
  if (micStream && micStream !== ms) micStream.getTracks().forEach((t) => t.stop());
  micStream = ms; ms.getAudioTracks().forEach(watchTrack); hookMic();
}
async function openCamera(withMic) {
  const micDead = !micStream || !trackOk(micStream.getAudioTracks()[0]);
  const wantMic = withMic || micDead;
  if (camStream) camStream.getTracks().forEach((t) => t.stop());
  const s = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: S.facing, width: { ideal: S.res === '4k' ? 3840 : 1920 }, height: { ideal: S.res === '4k' ? 2160 : 1080 }, frameRate: { ideal: 30, max: 30 } },
    audio: wantMic ? micConstraints() : false,
  });
  camStream = new MediaStream(s.getVideoTracks()); camStream.getVideoTracks().forEach(watchTrack);
  cam.srcObject = camStream; cam.play().catch(() => {});
  if (s.getAudioTracks().length) setMic(new MediaStream(s.getAudioTracks()));
}
// rede de segurança: a cada 2 s confere se câmera/mic continuam vivos (eventos de mute nem sempre chegam no iOS)
setInterval(() => { if (document.visibilityState === 'visible' && (camStream || micStream)) healCapture(false); }, 2000);
['pointerdown', 'touchend'].forEach((ev) => document.addEventListener(ev, () => { if (!captureHealthy()) healCapture(false); }, { passive: true }));
function micConstraints() {
  return { echoCancellation: !S.fone, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000, sampleSize: 16 };
}
let micChain = null, mixBus = null;
function ensureAudio() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return; // aparelho sem áudio web: o app segue funcionando sem sons/mixagem
    try { ac = new AC({ sampleRate: 48000, latencyHint: 'interactive' }); } catch { ac = new AC(); }
    recDest = ac.createMediaStreamDestination(); recDest.channelCount = 2;
    // mixagem da gravação → limitador → arquivo
    mixBus = ac.createGain(); const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.1;
    mixBus.connect(lim); lim.connect(recDest);
    analyser = ac.createAnalyser(); analyser.fftSize = 1024; micData = new Uint8Array(analyser.fftSize);
    vidGain = ac.createGain(); const src = ac.createMediaElementSource(vid);
    src.connect(vidGain); vidGain.connect(ac.destination); vidGain.connect(mixBus);
    sfxGain = ac.createGain(); sfxGain.connect(ac.destination); sfxGain.connect(mixBus);
    // cadeia da voz
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 85; hp.Q.value = 0.7;
    const mud = ac.createBiquadFilter(); mud.type = 'peaking'; mud.frequency.value = 300; mud.Q.value = 1; mud.gain.value = -2;
    const pres = ac.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3500; pres.Q.value = 0.8; pres.gain.value = 3;
    const air = ac.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 2;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 8; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.18;
    const make = ac.createGain(); make.gain.value = 1.8;
    hp.connect(mud); mud.connect(pres); pres.connect(air); air.connect(comp); comp.connect(make); make.connect(mixBus);
    micChain = hp;
  }
  if (ac.state !== 'running') ac.resume();
  hookMic();
}
function hookMic() {
  if (!ac || !micStream || micNode) return;
  micNode = ac.createMediaStreamSource(micStream); micNode.connect(analyser); micNode.connect(micChain);
}
// trocou "uso fone": pede o microfone de novo com/sem anti-eco
async function restartMic() {
  if (R.recording) return toast('Vale na próxima gravação');
  try {
    await reopenMic();
    toast(S.fone ? 'Voz de estúdio (com fone) 🎧' : 'Anti-eco ligado (sem fone) 🔊');
  } catch (e) { toast('Não consegui trocar o microfone: ' + e.message); }
}
document.addEventListener('pointerdown', () => ensureAudio(), { once: true });
document.addEventListener('touchend', () => ensureAudio(), { once: true });

/* ================= sons de reação (gravações reais em /sons) ================= */
const SOUNDS = [
  ['risada', '😂', 'Risada'], ['plateia', '🎭', 'Plateia'], ['aplausos', '👏', 'Aplausos'], ['buzina', '📯', 'Buzina'],
  ['rufar', '🥁', 'Rufar'], ['triste', '🎺', 'Triste'], ['grilo', '🦗', 'Grilo'], ['explosao', '💥', 'Boom'], ['campainha', '🔔', 'Ding'],
];
const bufs = {}, playing = new Map();
async function getBuf(key, url) {
  if (bufs[key]) return bufs[key];
  const ab = await (await fetch(url)).arrayBuffer();
  bufs[key] = await new Promise((res, rej) => ac.decodeAudioData(ab, res, rej));
  return bufs[key];
}
async function playSound(key, url, btn) {
  ensureAudio(); if (!ac) return toast('Esse aparelho não toca sons pelo app'); sfxGain.gain.value = S.sfxVol;
  if (playing.has(key)) { try { playing.get(key).stop(); } catch {} return; } // tocar de novo = parar
  try {
    const n = ac.createBufferSource(); n.buffer = await getBuf(key, url); n.connect(sfxGain); n.start();
    playing.set(key, n); btn.classList.add('hit');
    n.onended = () => { playing.delete(key); btn.classList.remove('hit'); };
  } catch (e) { console.warn(e); toast('Não consegui tocar esse som'); }
}
function soundBtn(key, icon, label, url, custom) {
  const b = document.createElement('button'); b.className = 'snd';
  b.innerHTML = '<i></i><span></span>'; b.querySelector('i').textContent = icon; b.querySelector('span').textContent = label;
  b.addEventListener('click', () => { if (b.dataset.longpress) { delete b.dataset.longpress; return; } playSound(key, url, b); });
  if (custom) {
    let t; b.addEventListener('pointerdown', () => { t = setTimeout(() => { b.dataset.longpress = 1; removeCustom(key); }, 800); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => clearTimeout(t)));
  }
  return b;
}
// sons do próprio usuário: ficam salvos no aparelho (IndexedDB)
function dbOpen() { return new Promise((res, rej) => { const r = indexedDB.open('reagindo', 2); r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains('sons')) db.createObjectStore('sons', { keyPath: 'id' }); if (!db.objectStoreNames.contains('gravacoes')) db.createObjectStore('gravacoes', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function dbAll() { try { const db = await dbOpen(); return await new Promise((res) => { const q = db.transaction('sons').objectStore('sons').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); } catch { return []; } }
async function dbTx(fn) { const db = await dbOpen(); return new Promise((res, rej) => { const t = db.transaction('sons', 'readwrite'); fn(t.objectStore('sons')); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function renderSounds() {
  const bar = $('#soundBar'); bar.innerHTML = '';
  SOUNDS.forEach(([k, i, l]) => bar.appendChild(soundBtn(k, i, l, 'sons/' + k + '.m4a')));
  for (const c of (await dbAll()).sort((a, b) => a.id.localeCompare(b.id))) bar.appendChild(soundBtn(c.id, c.icon || '🎵', c.name, URL.createObjectURL(c.blob), true));
  const add = document.createElement('button'); add.className = 'snd add'; add.innerHTML = '<i>＋</i><span>Meus sons</span>';
  add.addEventListener('click', () => $('#sndFile').click()); bar.appendChild(add);
  const mic = document.createElement('button'); mic.className = 'snd add'; mic.id = 'sndRec'; mic.innerHTML = '<i>🎙️</i><span>Gravar som</span>';
  mic.addEventListener('click', toggleSndRec); bar.appendChild(mic);
}
// adiciona vários de uma vez (o nome do arquivo vira o nome do botão)
$('#sndFile').addEventListener('change', async (e) => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  let ok = 0;
  for (const [i, f] of files.entries()) {
    let name = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 14) || 'Som';
    if (files.length === 1) name = (prompt('Nome do botão:', name) || name).slice(0, 14);
    try { await dbTx((st) => st.put({ id: 'u' + (Date.now() + i), name, blob: f })); ok++; } catch {}
  }
  await renderSounds(); toast(ok ? `${ok} som(ns) adicionado(s)! Segure o botão pra apagar` : 'Não consegui salvar');
});
// grava um som pelo microfone (ex.: o meme tocando em outro celular, ou você imitando)
let sndRec = null, sndChunks = [], sndTimer = null;
async function toggleSndRec() {
  const btn = $('#sndRec');
  if (sndRec && sndRec.state === 'recording') { sndRec.stop(); return; }
  if (!micStream) return toast('Libere o microfone primeiro');
  if (R.recording) return toast('Pare a gravação do vídeo antes');
  const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) || '';
  sndRec = new MediaRecorder(micStream, mime ? { mimeType: mime } : {}); sndChunks = [];
  sndRec.ondataavailable = (e) => { if (e.data.size) sndChunks.push(e.data); };
  sndRec.onstop = async () => {
    clearTimeout(sndTimer); btn.classList.remove('hit'); btn.querySelector('span').textContent = 'Gravar som';
    const blob = new Blob(sndChunks, { type: sndRec.mimeType || mime || 'audio/mp4' }); if (blob.size < 2000) return toast('Muito curto');
    const name = (prompt('Nome do botão:', 'Meme') || 'Meme').slice(0, 14);
    try { await dbTx((st) => st.put({ id: 'u' + Date.now(), name, icon: '🗣️', blob })); await renderSounds(); toast('Som salvo!'); } catch { toast('Não consegui salvar'); }
  };
  sndRec.start(); btn.classList.add('hit'); btn.querySelector('span').textContent = 'Parar (10s)';
  sndTimer = setTimeout(() => { if (sndRec.state === 'recording') sndRec.stop(); }, 10000);
  toast('Gravando som… toque de novo pra parar');
}
async function removeCustom(id) { if (!confirm('Apagar esse som?')) return; await dbTx((st) => st.delete(id)); delete bufs[id]; renderSounds(); }
renderSounds();

/* emojis */
$$('#emojiBar button[data-e]').forEach((b) => b.addEventListener('click', () => burst(b.dataset.e)));
function burst(e) {
  const W = cv.width, H = cv.height;
  for (let i = 0; i < 8; i++) R.particles.push({ e, x: W * (0.2 + Math.random() * 0.6), y: H * 0.9, vx: (Math.random() - 0.5) * W * 0.004,
    vy: -H * (0.006 + Math.random() * 0.007), s: W * (0.07 + Math.random() * 0.06), life: 1, rot: (Math.random() - 0.5) * 0.6 });
}

/* ================= geometria ================= */
function canvasSize() {
  const b = S.res === '4k' ? 2160 : S.res === '1080' ? 1080 : 720, l = Math.round(b * 16 / 9 / 2) * 2;
  return S.layout === 'pip169' ? [l, b] : S.layout === 'pip11' ? [b, b] : [b, l];
}
/* Encaixa o quadro em qualquer tela:
   - "wide"  (tablet/celular deitado, computador): vídeo à esquerda, controles numa coluna à direita
   - "mid"   (tablet em pé, celular mais "baixo"): vídeo entre a barra de cima e os controles, sem nada por cima
   - normal  (celular em pé): igual app de câmera, controles por cima da parte de baixo */
function sizeFrame() {
  const [W, H] = canvasSize();
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const vw = innerWidth, vh = innerHeight, a = vw / vh, body = document.body;
  const wide = a >= 1 && vw >= 560, mid = !wide && a > 0.6;
  body.classList.toggle('wide', wide); body.classList.toggle('mid', mid);
  const panel = wide ? (vw < 900 ? 320 : 380) : 0; document.documentElement.style.setProperty('--panel', panel + 'px');
  let aw = vw, ah = vh, top = 0, cx = vw / 2;
  if (wide) { aw = vw - panel - 24; ah = vh - 24; cx = (vw - panel) / 2; }
  else if (mid) { const tb = $('.top').getBoundingClientRect().bottom + 8, bh = $('.bottom').offsetHeight + 6; aw = vw - 24; ah = Math.max(160, vh - tb - bh); top = tb; }
  const sc = Math.min(aw / W, ah / H), w = W * sc, h = H * sc;
  box.style.width = w + 'px'; box.style.height = h + 'px'; box.style.left = cx + 'px';
  if (wide) top = (vh - h) / 2;
  else if (mid) top += (ah - h) / 2;
  else top = S.layout === 'pip169' || S.layout === 'pip11' ? Math.max(0, (vh - h) / 2 - 90) : 0;
  box.style.top = top + 'px';
  box.style.borderRadius = wide || mid ? '14px' : '0';
  box.style.setProperty('--pf', Math.max(11, Math.min(19, w * 0.046)) + 'px'); // botões sobre o vídeo acompanham o tamanho dele
}
addEventListener('resize', sizeFrame);
addEventListener('orientationchange', () => setTimeout(sizeFrame, 300));
if (window.visualViewport) visualViewport.addEventListener('resize', sizeFrame);
// os controles de baixo mudam de altura (sons, emojis, fila…): reencaixa o vídeo
if (window.ResizeObserver) new ResizeObserver(() => { if (document.body.classList.contains('mid')) sizeFrame(); }).observe($('.bottom'));

function layout(W, H) {
  if (S.layout === 'split') {
    const a = S.camTop ? S.split : 1 - S.split, top = { x: 0, y: 0, w: W, h: H * a }, bot = { x: 0, y: H * a, w: W, h: H * (1 - a) };
    return S.camTop ? { cam: top, video: bot, shape: 'full', line: H * a } : { video: top, cam: bot, shape: 'full', line: H * a };
  }
  const s = S.camSize * Math.min(W, H) * (S.layout === 'split' || S.layout === 'pip916' ? 1.15 : 1) * (1 + (punchK() - 1) * 0.6), w = s,
    h = S.camShape === 'circle' || S.camShape === 'square' ? s : S.camShape === 'free' ? s * 1.3 : s * 1.25;
  const x = Math.max(0, Math.min(W - w, S.camX * W - w / 2)), y = Math.max(0, Math.min(H - h, S.camY * H - h / 2));
  return { video: { x: 0, y: 0, w: W, h: H }, cam: { x, y, w, h }, shape: S.camShape };
}
function contentRect(r, aspect, fill) {
  const sc = fill ? Math.max(r.w / aspect, r.h) : Math.min(r.w / aspect, r.h);
  const dw = aspect * sc * S.zoom, dh = sc * S.zoom;
  return { x: r.x + (r.w - dw) / 2 + S.offX * r.w, y: r.y + (r.h - dh) / 2 + S.offY * r.h, w: dw, h: dh };
}
function camRect(r, aspect) {
  const sc = Math.max(r.w / aspect, r.h) * S.camZoom * punchK(), w = aspect * sc, h = sc;
  return { x: r.x + (r.w - w) / 2 + S.camOffX * r.w, y: r.y + (r.h - h) / 2 + S.camOffY * r.h, w, h };
}
const pct = (v, t) => (Math.round(v / t * 1e5) / 1e3) + '%';
let ytKey = '';
function placeOverlays(L) {
  const W = cv.width, H = cv.height, v = L.video;
  if (isYT()) {
    // iPhone: redimensionar o iframe não dá zoom no player do YouTube; então o iframe fica no
    // tamanho "base" e o zoom/movimento é feito com transform (escala de verdade, por cima de tudo)
    const asp = S.ytVertical ? 9 / 16 : 16 / 9, c = contentRect(v, asp, S.fill);
    const z = S.zoom, bw = c.w / z, bh = c.h / z, bx = c.x + (c.w - bw) / 2, by = c.y + (c.h - bh) / 2;
    const key = [v.x, v.y, v.w, v.h, bx, by, bw, bh].join();
    const w = $('#ytWrap').style, f = $('#yt');
    if (key !== ytKey) { ytKey = key; w.left = pct(v.x, W); w.top = pct(v.y, H); w.width = pct(v.w, W); w.height = pct(v.h, H); }
    if (f) { // reaplica sempre: o player do YouTube às vezes reescreve o estilo do iframe
      const want = { left: pct(bx - v.x, v.w), top: pct(by - v.y, v.h), width: pct(bw, v.w), height: pct(bh, v.h),
        transform: `scale(${Math.round(z * 1000) / 1000})`, transformOrigin: 'center center' };
      for (const k in want) if (f.style[k] !== want[k]) f.style[k] = want[k];
    }
  }
  const am = $('#addMedia').style; am.left = pct(v.x + v.w / 2, W); am.top = pct(v.y + v.h / 2, H);
  if (L.line != null) { const sp = $('#splitPill').style; sp.left = '50%'; sp.top = pct(L.line, H); }
  const ch = $('#camHit').style;
  if (L.shape === 'full') ch.display = 'none';
  else { ch.display = 'block'; ch.left = pct(L.cam.x, W); ch.top = pct(L.cam.y, H); ch.width = pct(L.cam.w, W); ch.height = pct(L.cam.h, H); ch.borderRadius = L.shape === 'circle' ? '50%' : L.shape === 'free' ? '0' : '10%'; }
}

/* ================= desenho ================= */
function rrect(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function drawImg(el, r, c, mirror) {
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  if (mirror) { ctx.translate(c.x * 2 + c.w, 0); ctx.scale(-1, 1); }
  ctx.drawImage(el, c.x, c.y, c.w, c.h); ctx.restore();
}
function coverRect(r, aspect) { const sc = Math.max(r.w / aspect, r.h); const w = aspect * sc, h = sc; return { x: r.x + (r.w - w) / 2, y: r.y + (r.h - h) / 2, w, h }; }
function drawCam(L) {
  const r = L.cam, ok = cam.readyState >= 2 && cam.videoWidth, src = window.camSource ? camSource(r) : cam;
  const clear = window.camTransparent && camTransparent();
  ctx.save();
  if (L.shape === 'circle') { ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2); ctx.clip(); }
  else if (L.shape === 'rect' || L.shape === 'square') { rrect(r.x, r.y, r.w, r.h, r.w * (L.shape === 'square' ? 0.06 : 0.1)); ctx.clip(); }
  if (!clear) { ctx.fillStyle = '#222'; ctx.fillRect(r.x, r.y, r.w, r.h); }
  if (ok) drawImg(src, r, camRect(r, cam.videoWidth / cam.videoHeight), S.mirror);
  else { ctx.fillStyle = '#777'; ctx.font = `600 ${Math.round(r.w * 0.06)}px -apple-system,sans-serif`; ctx.textAlign = 'center'; ctx.fillText('câmera desligada', r.x + r.w / 2, r.y + r.h / 2); }
  ctx.restore();
  if (L.shape !== 'full' && L.shape !== 'free') {
    ctx.save(); ctx.lineWidth = Math.max(5, r.w * 0.025) + R.talking * r.w * 0.03; ctx.strokeStyle = R.talking > 0.2 ? '#ff3b30' : '#fff';
    if (L.shape === 'circle') { ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2); } else rrect(r.x, r.y, r.w, r.h, r.w * (L.shape === 'square' ? 0.06 : 0.1));
    ctx.stroke(); ctx.restore();
  }
}
function drawBadge(v) {
  const fs = Math.round(Math.min(cv.width, cv.height) * 0.04);
  ctx.save(); ctx.font = `800 ${fs}px -apple-system,Segoe UI,Roboto,sans-serif`;
  const txt = '❚❚ PAUSEI PRA COMENTAR', tw = ctx.measureText(txt).width, pad = fs * 0.6, x = v.x + fs * 0.6, y = v.y + fs * 0.6;
  ctx.globalAlpha = 0.65 + 0.35 * Math.abs(Math.sin(performance.now() / 400));
  ctx.fillStyle = '#ff3b30'; rrect(x, y, tw + pad * 2, fs * 1.8, fs * 0.9); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + pad, y + fs * 0.92); ctx.restore();
}
function wrap(text, maxW) {
  const out = []; let cur = '';
  for (const w of text.split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur); return out;
}
function drawBubble(v) {
  const fs = Math.round(Math.min(cv.width, cv.height) * 0.05);
  ctx.save(); ctx.font = `800 ${fs}px -apple-system,Segoe UI,Roboto,sans-serif`;
  const lines = wrap(R.bubble, v.w * 0.78), lh = fs * 1.2;
  const bw = Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs * 1.4, bh = lines.length * lh + fs * 0.9;
  const x = v.x + (v.w - bw) / 2, y = v.y + v.h * 0.1 + fs;
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = fs * 0.6; ctx.fillStyle = '#fff'; rrect(x, y, bw, bh, fs * 0.6); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x + bw * 0.7, y + bh - 1); ctx.lineTo(x + bw * 0.78, y + bh + fs * 0.8); ctx.lineTo(x + bw * 0.6, y + bh - 1); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = '#111'; ctx.textBaseline = 'top'; ctx.textAlign = 'center';
  lines.forEach((l, i) => ctx.fillText(l, x + bw / 2, y + fs * 0.45 + i * lh)); ctx.restore();
}
function drawParticles() {
  R.particles = R.particles.filter((p) => p.life > 0);
  for (const p of R.particles) {
    const k = frameK; p.x += p.vx * k; p.y += p.vy * k; p.vy *= Math.pow(0.985, k); p.life -= 0.012 * k;
    ctx.save(); ctx.globalAlpha = Math.min(1, p.life * 2); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.font = `${p.s}px "Apple Color Emoji","Segoe UI Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(p.e, 0, 0); ctx.restore();
  }
}
let talkHold = 0, lastYTVol = -1;
function audioTick() {
  let talking = false, rms = 0;
  if (analyser && micNode) {
    analyser.getByteTimeDomainData(micData);
    let sum = 0; for (let i = 0; i < micData.length; i++) { const d = (micData[i] - 128) / 128; sum += d * d; }
    rms = Math.sqrt(sum / micData.length); if (rms > 0.035) talkHold = performance.now() + 450; talking = performance.now() < talkHold;
  }
  R.talking += ((talking ? Math.min(1, rms * 8) : 0) - R.talking) * 0.25;
  const target = S.vol * (S.duck && talking ? 0.25 : 1);
  if (vidGain) vidGain.gain.setTargetAtTime(target, ac.currentTime, 0.08);
  if (isYT() && R.ytReady) { const v = Math.round(target * 100); if (v !== lastYTVol) { lastYTVol = v; try { R.yt.setVolume(v); } catch {} } }
}
let lastDraw = 0, frameK = 1, vfN = 0; const FRAME_MS = 1000 / 30; let recTrack = null;
/* quadro do vídeo da galeria guardado no tamanho que aparece na tela.
   Vídeo pesado (4K/60, HDR): se o aparelho apertar, atualiza em quadros alternados em vez de travar. */
const vc = document.createElement('canvas'), vcx = vc.getContext('2d');
/* foto: redimensiona UMA vez pro tamanho da tela (foto de 12 MP redesenhada a cada quadro travaria) */
const ic = document.createElement('canvas'), icx = ic.getContext('2d'); let icSrc = null;
function imgFrame(img, c) {
  const w = Math.max(2, Math.min(img.naturalWidth, Math.round(c.w))), h = Math.max(2, Math.round(w * img.naturalHeight / img.naturalWidth));
  if (icSrc !== img || ic.width !== w || ic.height !== h) { ic.width = w; ic.height = h; icx.imageSmoothingEnabled = true; icx.imageSmoothingQuality = 'high'; icx.drawImage(img, 0, 0, w, h); icSrc = img; }
  return ic;
}
function videoFrame(c) {
  const skip = (window.perfLevel || 0) >= 1 && !R.paused ? 2 : 1;
  const w = Math.max(2, Math.min(vid.videoWidth, Math.round(c.w))), h = Math.max(2, Math.round(w * vid.videoHeight / vid.videoWidth));
  const resized = vc.width !== w || vc.height !== h;
  if (resized) { vc.width = w; vc.height = h; vcx.imageSmoothingEnabled = true; vcx.imageSmoothingQuality = 'high'; }
  if (resized || R.paused || seeking || (vfN++ % skip) === 0) vcx.drawImage(vid, 0, 0, w, h);
  return vc;
}
function frame(now) {
  requestAnimationFrame(frame);
  // desenha no máximo a 30 quadros/s: é a velocidade da gravação, e metade do trabalho (não trava com vídeo 4K/60)
  now = now || performance.now(); if (now - lastDraw < FRAME_MS - 6) return;
  frameK = lastDraw ? Math.min(3, (now - lastDraw) / 16.7) : 2;
  // relógio fixo de 33,3 ms: o atraso de um quadro não empurra os próximos (antes o ritmo oscilava entre 20 e 30 qps)
  lastDraw = now - lastDraw > FRAME_MS * 3 ? now : lastDraw + FRAME_MS;
  audioTick();
  const W = cv.width, H = cv.height, L = layout(W, H), v = L.video;
  if (isYT()) ctx.clearRect(0, 0, W, H);
  else {
    ctx.fillStyle = '#111'; ctx.fillRect(0, 0, W, H);
    if (R.source && vid.readyState >= 2 && vid.videoWidth) { ctx.fillStyle = '#000'; ctx.fillRect(v.x, v.y, v.w, v.h); const c = contentRect(v, vid.videoWidth / vid.videoHeight, S.fill); drawImg(videoFrame(c), v, c, false); }
    else if (isImg() && R.source.img.complete && R.source.img.naturalWidth) { const im = R.source.img; ctx.fillStyle = '#000'; ctx.fillRect(v.x, v.y, v.w, v.h); const c = contentRect(v, im.naturalWidth / im.naturalHeight, S.fill); drawImg(imgFrame(im, c), v, c, false); }
  }
  drawCam(L);
  if (L.shape === 'full') { ctx.fillStyle = 'rgba(255,255,255,.15)'; ctx.fillRect(0, L.line - 1, W, 2); }
  if (R.source && R.paused && S.badge && curTime() > 0.1) drawBadge(v);
  drawStrokes();
  if (R.replayEnd != null) drawReplayTag(v);
  if (R.bubble) drawBubble(v);
  if (window.extrasDraw) extrasDraw(L);
  drawParticles();
  drawWatermark();
  if (recTrack && R.recording) { try { recTrack.requestFrame(); } catch {} }
  drawPunchFlash(L);
  if (R.replayEnd != null && curTime() >= R.replayEnd) endReplay();
  placeOverlays(L);
  const d = duration(), t = curTime();
  if (!seeking) { seekBar.value = d ? (t / d) * 1000 : 0; $('#tCur').textContent = fmt(t); }
  $('#tDur').textContent = fmt(d);
  const q = $('#qualityPill');
  const resL = S.res === '4k' ? '4K' : S.res + 'p', asp = S.layout === 'pip169' ? '16:9' : S.layout === 'pip11' ? '1:1' : '9:16';
  q.textContent = R.recording ? (rec && rec.state === 'paused' ? '⏸ ' : '● REC ') + fmt(window.recElapsed ? recElapsed() : (performance.now() - R.recStart) / 1000) : (isYT() ? 'YouTube ' + asp : resL + '·30 ' + asp);
  document.body.classList.toggle('recording', R.recording);
  q.classList.toggle('rec', R.recording);
}

/* ================= gestos ================= */
function rel(e) { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; }
// tocar no vídeo = pausar/play (modo arquivo)
let tap = null;
cv.addEventListener('pointerdown', (e) => { tap = { x: e.clientX, y: e.clientY }; });
cv.addEventListener('pointerup', (e) => { if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10 && R.source) togglePlay(); tap = null; });
// arrastar e pinçar a câmera
const camHit = $('#camHit'), ptrs = new Map(); let camDrag = null;
camHit.addEventListener('pointerdown', (e) => {
  camHit.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, rel(e));
  const pts = [...ptrs.values()];
  camDrag = pts.length === 1 ? { mode: 'move', p: pts[0], x: S.camX, y: S.camY, moved: false }
    : { mode: 'pinch', d: Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]), s: S.camSize };
});
camHit.addEventListener('pointermove', (e) => {
  if (!ptrs.has(e.pointerId) || !camDrag) return; ptrs.set(e.pointerId, rel(e)); const pts = [...ptrs.values()];
  if (camDrag.mode === 'pinch' && pts.length >= 2) {
    const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]); S.camSize = Math.max(0.18, Math.min(0.75, camDrag.s * d / camDrag.d));
  } else if (camDrag.mode === 'move') {
    const [x, y] = pts[0]; if (Math.hypot(x - camDrag.p[0], y - camDrag.p[1]) > 0.01) camDrag.moved = true;
    S.camX = Math.max(0, Math.min(1, camDrag.x + x - camDrag.p[0])); S.camY = Math.max(0, Math.min(1, camDrag.y + y - camDrag.p[1]));
  }
});
function camUp(e) {
  ptrs.delete(e.pointerId);
  if (camDrag && camDrag.mode === 'move' && !camDrag.moved && ptrs.size === 0 && R.source) togglePlay();
  if (ptrs.size === 0) { camDrag = null; save(); applyUI(); }
}
camHit.addEventListener('pointerup', camUp); camHit.addEventListener('pointercancel', camUp);
// ajustar divisão
const sp = $('#splitPill'); let spDrag = false;
sp.addEventListener('pointerdown', (e) => { spDrag = true; sp.setPointerCapture(e.pointerId); });
sp.addEventListener('pointermove', (e) => { if (!spDrag) return; const y = rel(e)[1]; S.split = Math.max(0.2, Math.min(0.8, S.camTop ? y : 1 - y)); });
sp.addEventListener('pointerup', () => { spDrag = false; save(); });
sp.addEventListener('click', () => {});

/* ================= modo AJUSTAR: arrastar = mover, pinçar = zoom ================= */
const adj = $('#adjHit'), aptrs = new Map(); let ag = null, lastTapT = 0;
function setAdjust(on) {
  document.body.classList.toggle('adjusting', on); $('#adjBtn').classList.toggle('on', on);
  if (on) { if (document.body.classList.contains('drawing')) setDrawing(false); closeSheets(); toast('Arraste pra mover · Pince pra dar zoom · 2 toques = resetar', 3200); } else save();
}
$('#adjBtn').addEventListener('click', () => setAdjust(!document.body.classList.contains('adjusting')));
$('#adjDone').addEventListener('click', () => setAdjust(false));
function cpt(e) { const r = box.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * cv.width, (e.clientY - r.top) / r.height * cv.height]; }
const inR = (p, r) => p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;
function agStart(keepTarget) {
  const pts = [...aptrs.values()], L = layout(cv.width, cv.height);
  const c = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  const d = pts.length > 1 ? Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) : 0;
  const target = keepTarget || (inR(pts[0], L.cam) ? 'cam' : 'video');
  ag = { target, c, d, L, snap: { ...S } };
}
adj.addEventListener('pointerdown', (e) => {
  adj.setPointerCapture(e.pointerId); aptrs.set(e.pointerId, cpt(e)); agStart(ag && ag.target);
  if (aptrs.size === 1) { // duplo toque reseta
    const now = performance.now();
    if (now - lastTapT < 300) {
      if (ag.target === 'cam') Object.assign(S, { camZoom: 1, camOffX: 0, camOffY: 0 }); else Object.assign(S, { zoom: 1, offX: 0, offY: 0 });
      toast('Resetado'); save(); applyUI(); agStart(ag.target);
    }
    lastTapT = now;
  }
});
adj.addEventListener('pointermove', (e) => {
  if (!aptrs.has(e.pointerId) || !ag) return; aptrs.set(e.pointerId, cpt(e));
  const pts = [...aptrs.values()], s0 = ag.snap, L = ag.L, W = cv.width, H = cv.height;
  const c = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  const dx = c[0] - ag.c[0], dy = c[1] - ag.c[1];
  const k = pts.length > 1 && ag.d > 0 ? Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]) / ag.d : 1;
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));
  if (ag.target === 'video') {
    const r = L.video; S.zoom = cl(s0.zoom * k, 0.5, 5); S.offX = cl(s0.offX + dx / r.w, -1.5, 1.5); S.offY = cl(s0.offY + dy / r.h, -1.5, 1.5);
  } else if (L.shape === 'full') { // câmera na tela dividida: zoom/mover dentro da metade
    const r = L.cam; S.camZoom = cl(s0.camZoom * k, 1, 4); S.camOffX = cl(s0.camOffX + (S.mirror ? -dx : dx) / r.w, -1, 1); S.camOffY = cl(s0.camOffY + dy / r.h, -1, 1);
  } else { // câmera no canto: arrastar move a bolha, pinçar muda o tamanho
    S.camX = cl(s0.camX + dx / W, 0, 1); S.camY = cl(s0.camY + dy / H, 0, 1); S.camSize = cl(s0.camSize * k, 0.18, 0.8);
  }
});
function adjUp(e) {
  aptrs.delete(e.pointerId);
  if (aptrs.size) agStart(ag && ag.target); else { ag = null; save(); applyUI(); }
}
adj.addEventListener('pointerup', adjUp); adj.addEventListener('pointercancel', adjUp);

/* ================= DESENHAR NA TELA ================= */
const drawHit = $('#drawHit'); let curStroke = null;
function setDrawing(on) {
  document.body.classList.toggle('drawing', on); $('#tbDraw').classList.toggle('on', on);
  if (on) { closeSheets(); setAdjust(false); if (!R.paused) pauseMedia(); }
  syncDrawBar();
}
function syncDrawBar() {
  $$('#drawBar [data-color]').forEach((b) => b.classList.toggle('on', b.dataset.color === S.penColor));
  $$('#drawBar [data-tool]').forEach((b) => b.classList.toggle('on', b.dataset.tool === S.penTool));
}
$('#tbDraw').addEventListener('click', () => setDrawing(!document.body.classList.contains('drawing')));
$('#drawDone').addEventListener('click', () => setDrawing(false));
$('#drawUndo').addEventListener('click', () => R.strokes.pop());
$('#drawClearBtn').addEventListener('click', () => { R.strokes = []; });
$$('#drawBar [data-color]').forEach((b) => b.addEventListener('click', () => { S.penColor = b.dataset.color; save(); syncDrawBar(); }));
$$('#drawBar [data-tool]').forEach((b) => b.addEventListener('click', () => { S.penTool = b.dataset.tool; save(); syncDrawBar(); }));
drawHit.addEventListener('pointerdown', (e) => {
  if (curStroke) return; drawHit.setPointerCapture(e.pointerId);
  curStroke = { id: e.pointerId, tool: S.penTool, color: S.penColor, pts: [cpt(e)] }; R.strokes.push(curStroke);
});
drawHit.addEventListener('pointermove', (e) => {
  if (!curStroke || e.pointerId !== curStroke.id) return; const p = cpt(e);
  if (curStroke.tool === 'pen') curStroke.pts.push(p); else curStroke.pts[1] = p;
});
function drawUp(e) {
  if (!curStroke || e.pointerId !== curStroke.id) return;
  if (curStroke.pts.length < 2) R.strokes.pop(); // toque sem arrastar
  curStroke = null;
}
drawHit.addEventListener('pointerup', drawUp); drawHit.addEventListener('pointercancel', drawUp);
function drawStrokes() {
  if (!R.strokes.length) return;
  const lw = Math.min(cv.width, cv.height) * 0.013;
  for (const st of R.strokes) {
    const P = st.pts; if (P.length < 2) continue;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = st.color; ctx.fillStyle = st.color; ctx.lineWidth = lw;
    ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = lw * 0.8;
    ctx.beginPath();
    if (st.tool === 'pen') { ctx.moveTo(P[0][0], P[0][1]); for (let i = 1; i < P.length; i++) ctx.lineTo(P[i][0], P[i][1]); ctx.stroke(); }
    else if (st.tool === 'circle') {
      const [a, b] = P; ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 + 1, Math.abs(b[1] - a[1]) / 2 + 1, 0, 0, Math.PI * 2); ctx.stroke();
    } else { // seta
      const [a, b] = P, ang = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = lw * 4.2;
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0] - Math.cos(ang) * hl * 0.6, b[1] - Math.sin(ang) * hl * 0.6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(b[0], b[1]);
      ctx.lineTo(b[0] - hl * Math.cos(ang - 0.45), b[1] - hl * Math.sin(ang - 0.45));
      ctx.lineTo(b[0] - hl * Math.cos(ang + 0.45), b[1] - hl * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

/* ================= REPLAY EM CÂMERA LENTA ================= */
function setRate(r) { if (isYT()) { if (R.ytReady) try { R.yt.setPlaybackRate(r); } catch {} } else vid.playbackRate = r; }
$('#replayBtn').addEventListener('click', () => {
  if (!R.source) return;
  const t = curTime(); R.replayEnd = t; seek(Math.max(0, t - 5)); setRate(0.5); R.bubble = '';
  if (R.paused) playMedia();
});
function endReplay() { R.replayEnd = null; setRate(1); }
function drawReplayTag(v) {
  const fs = Math.round(Math.min(cv.width, cv.height) * 0.045);
  ctx.save(); ctx.font = `900 ${fs}px -apple-system,Segoe UI,Roboto,sans-serif`;
  const txt = '⟲ REPLAY  0.5x', tw = ctx.measureText(txt).width, pad = fs * 0.7, x = v.x + v.w - tw - pad * 2 - fs * 0.6, y = v.y + fs * 0.6;
  ctx.fillStyle = 'rgba(0,0,0,.65)'; rrect(x, y, tw + pad * 2, fs * 1.9, fs * 0.4); ctx.fill();
  ctx.fillStyle = '#ffd60a'; ctx.fillRect(x, y, fs * 0.25, fs * 1.9);
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + pad, y + fs * 0.97); ctx.restore();
}

/* ================= ZOOM DRAMÁTICO ================= */
function punchK() {
  if (!R.punch) return 1;
  const t = (performance.now() - R.punch) / 1000;
  if (t > 1.5) { R.punch = 0; return 1; }
  const inn = Math.min(1, t / 0.12), out = t > 1.15 ? Math.min(1, (t - 1.15) / 0.35) : 0;
  const e = (x) => 1 - Math.pow(1 - x, 3);
  return 1 + 0.65 * e(inn) * (1 - e(out));
}
$('#punchBtn').addEventListener('click', () => { R.punch = performance.now(); });
function drawPunchFlash(L) {
  if (!R.punch) return; const t = (performance.now() - R.punch) / 1000; if (t > 0.35) return;
  const r = L.cam; ctx.save(); ctx.globalAlpha = 0.5 * (1 - t / 0.35); ctx.fillStyle = '#fff';
  if (L.shape === 'circle') { ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, 0, Math.PI * 2); ctx.fill(); } else ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.restore();
}

/* ================= MARCA D'ÁGUA ================= */
$('#wmText').addEventListener('input', (e) => { S.wmText = e.target.value.slice(0, 30); save(); });
function drawWatermark() {
  const t = (S.wmText || '').trim(); if (!S.wmOn || !t) return;
  const W = cv.width, H = cv.height, fs = Math.round(Math.min(W, H) * 0.036);
  ctx.save(); ctx.font = `800 ${fs}px -apple-system,Segoe UI,Roboto,sans-serif`;
  const tw = ctx.measureText(t).width, pad = fs * 0.6, w = tw + pad * 2, h = fs * 1.7, x = W - w - fs * 0.7, y = H - h - fs * 0.7;
  ctx.globalAlpha = 0.85; ctx.fillStyle = 'rgba(0,0,0,.55)'; rrect(x, y, w, h, h / 2); ctx.fill();
  ctx.globalAlpha = 1; ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + pad, y + h / 2 + 1); ctx.restore();
}

/* ================= CONTAGEM 3-2-1 ================= */
let countingDown = false;
function withCountdown(cb) {
  if (!S.countdown) return cb();
  countingDown = true; const el = $('#countdown'); let n = 3;
  const step = () => {
    if (n === 0) { el.classList.add('hidden'); countingDown = false; return cb(); }
    el.textContent = n; el.classList.remove('hidden', 'tick'); void el.offsetWidth; el.classList.add('tick'); n--; setTimeout(step, 1000);
  };
  step();
}
// iPhone só deixa dar play sozinho depois se o vídeo for "destravado" num toque
function unlockVideo() {
  if (isYT() || !R.source || !R.paused) return;
  ensureAudio(); R.unlocking = true;
  vid.play().then(() => { vid.pause(); }).catch(() => {}).finally(() => setTimeout(() => { R.unlocking = false; }, 50));
}

/* ================= gravação ================= */
let rec = null, chunks = [], recMime = '', lastBlob = null;
$('#recBtn').addEventListener('click', () => {
  if (R.recording) return stopRec();
  if (isYT()) return openSheet('#ytRecSheet');
  if (countingDown) return;
  unlockVideo();
  withCountdown(() => { startRec(); if (R.source && R.paused) playMedia(); });
});
$('#goClean').addEventListener('click', () => { closeSheets(); document.body.classList.add('clean'); withCountdown(() => { if (R.paused) playMedia(); }); });
$('#cleanExit').addEventListener('click', () => document.body.classList.remove('clean'));
$('#recCamOnly').addEventListener('click', () => { closeSheets(); startRec(); });
function startRec() {
  if (!window.MediaRecorder || !cv.captureStream) return toast('Seu navegador não grava. Atualize o iOS.');
  ensureAudio();
  // captura manual: entra exatamente 1 quadro por desenho (requestFrame); sem isso o navegador captura por conta e duplica/pula
  let vs = cv.captureStream(0); recTrack = vs.getVideoTracks()[0];
  if (!recTrack || typeof recTrack.requestFrame !== 'function') { vs = cv.captureStream(30); recTrack = null; }
  const stream = new MediaStream([...vs.getVideoTracks(), ...recDest.stream.getAudioTracks()]);
  // H.264 High (aceleração por hardware) antes do baseline 3.0, que em 1080p caía no codificador por software e travava;
  // VP8 antes do VP9 (VP9 é pesado demais pra codificar ao vivo no celular)
  recMime = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.4d0028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
    .find((m) => MediaRecorder.isTypeSupported(m)) || '';
  // quadro-chave a cada 2 s: no Chrome o MP4 só entrega pedaço em quadro-chave; sem isso, se o app fechasse, quase nada era recuperável
  const vbps = S.res === '4k' ? 30000000 : S.res === '1080' ? 14000000 : 8000000;
  try { rec = new MediaRecorder(stream, recMime ? { mimeType: recMime, videoBitsPerSecond: vbps, audioBitsPerSecond: 192000, videoKeyFrameIntervalDuration: 2000 } : {}); }
  catch (e) { return toast('Erro ao gravar: ' + e.message); }
  if (window.onRecStart) onRecStart();
  chunks = []; rec.ondataavailable = (e) => { if (e.data && e.data.size) { chunks.push(e.data); if (window.recSafeChunk) recSafeChunk(e.data); } }; rec.onstop = finishRec;
  rec.onerror = (e) => { console.error('MediaRecorder', e.error || e); toast('A gravação deu erro, salvando o que deu…', 4000); stopRec(); };
  if (window.recSafeStart) recSafeStart(rec.mimeType || recMime, 'React ' + (R.source && R.source.name ? '· ' + R.source.name.replace(/\.[^.]+$/, '').slice(0, 24) : ''));
  rec.start(1000);
  R.recording = true; R.recStart = performance.now(); $('#recBtn').classList.add('on');
  toast(R.source ? 'Gravando! Dê play e reaja 🎙️' : 'Gravando sua câmera');
  if (window.prompterOnRec) prompterOnRec(true);
}
function stopRec() { recTrack = null; if (rec && rec.state !== 'inactive') rec.stop(); R.recording = false; $('#recBtn').classList.remove('on'); if (window.prompterOnRec) prompterOnRec(false); }
async function finishRec() {
  const type = (rec && rec.mimeType) || recMime || 'video/mp4';
  const raw = new Blob(chunks, { type });
  $('#lastBtn').classList.remove('hidden'); $('#result').classList.remove('hidden');
  lastBlob = await prepareForPhotos(raw);
  if (window.saveHistory) await saveHistory(lastBlob, 'React ' + (R.source && R.source.name ? '· ' + R.source.name.replace(/\.[^.]+$/, '').slice(0, 24) : ''));
  if (window.recSafeDone) recSafeDone();
}
// converte pro MP4 padrão (o iPhone só mostra "Salvar Vídeo" pra esse formato) e prepara a tela de resultado
async function prepareForPhotos(blob) {
  const btn = $('#saveBtn'); btn.disabled = true; btn.textContent = '⏳ Preparando pro app Fotos…';
  const out = window.fixMp4 ? await fixMp4(blob) : blob;
  const url = URL.createObjectURL(out), ext = (out.type || '').includes('webm') ? 'webm' : 'mp4';
  $('#resultVid').src = url; $('#dlBtn').href = url; $('#dlBtn').download = 'react-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.' + ext;
  btn.disabled = false; btn.textContent = '📲 Salvar no app Fotos';
  return out;
}
$('#lastBtn').addEventListener('click', () => $('#result').classList.remove('hidden'));
$('#saveBtn').addEventListener('click', async () => {
  if (!lastBlob) return;
  // tipo "limpo" (sem codecs) — o iOS só oferece "Salvar Vídeo" (app Fotos) pra video/mp4 simples
  const base = lastBlob.type.split(';')[0] || 'video/mp4';
  const file = new File([lastBlob], $('#dlBtn').download, { type: base });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); toast('Se escolheu “Salvar Vídeo”, está no app Fotos ✅', 3500); }
    catch (e) { if (e.name !== 'AbortError') toast('Não abriu o compartilhar: ' + e.message); }
  } else { $('#dlBtn').click(); toast('Baixado em Arquivos › Downloads. Abra e toque em Compartilhar › Salvar Vídeo', 5000); }
});
$('#closeResult').addEventListener('click', () => { $('#result').classList.add('hidden'); $('#resultVid').pause(); });

/* ================= início ================= */
async function wake() { try { await navigator.wakeLock.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { wake(); healCapture(false); } });
applyUI(); setPaused(true); wake(); requestAnimationFrame(frame);
(async () => {
  try { await getCam(); }
  catch (e) { console.warn(e); toast('Permita câmera e microfone (Ajustes › Safari › Câmera/Microfone)', 5000); }
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
