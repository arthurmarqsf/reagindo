/* Reagindo — segurança: (1) a gravação vai sendo salva em pedaços no aparelho e volta se o app fechar/travar,
   (2) registro de erros + tela de Diagnóstico. Carrega ANTES do app.js pra pegar até os erros do começo. */
(function () {
  const VERSAO = 'v20';
  /* ============ registro de erros ============ */
  const LOG_KEY = 'reagindo-log';
  let log = [];
  try { log = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); } catch { log = []; }
  function logAdd(kind, msg) {
    msg = String(msg || '').slice(0, 400);
    const last = log[log.length - 1];
    if (last && last.m === msg && last.k === kind) { last.n = (last.n || 1) + 1; last.t = Date.now(); }
    else log.push({ t: Date.now(), k: kind, m: msg, v: VERSAO });
    if (log.length > 60) log = log.slice(-60);
    try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch {}
  }
  window.logAdd = logAdd;
  window.addEventListener('error', (e) => logAdd('erro', (e.message || 'erro') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : '')));
  window.addEventListener('unhandledrejection', (e) => logAdd('promessa', e.reason && (e.reason.stack || e.reason.message) || e.reason));
  const cw = console.warn.bind(console), ce = console.error.bind(console);
  console.warn = (...a) => { logAdd('aviso', a.map(fmtArg).join(' ')); cw(...a); };
  console.error = (...a) => { logAdd('erro', a.map(fmtArg).join(' ')); ce(...a); };
  function fmtArg(x) { return x instanceof Error ? (x.name + ': ' + x.message) : typeof x === 'object' ? (() => { try { return JSON.stringify(x); } catch { return String(x); } })() : String(x); }

  /* ============ gravação salva em pedaços ============ */
  let dbP = null;
  function db() {
    return dbP || (dbP = new Promise((res, rej) => {
      const r = indexedDB.open('reagindo-seguro', 1);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('pedacos', { autoIncrement: true }).createIndex('sid', 'sid'); d.createObjectStore('sessoes', { keyPath: 'sid' }); };
      r.onsuccess = () => res(r.result); r.onerror = () => { dbP = null; rej(r.error); };
    }));
  }
  function tx(stores, mode, fn) {
    return db().then((d) => new Promise((res, rej) => { const t = d.transaction(stores, mode); const out = fn(t); t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }));
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  let cur = null, fila = Promise.resolve(), falhou = false;
  window.recSafeStart = async (mime, label) => {
    cur = { sid: 's' + Date.now(), mime: mime || 'video/mp4', label: label || 'React', inicio: Date.now(), n: 0 }; falhou = false;
    fila = tx(['sessoes'], 'readwrite', (t) => t.objectStore('sessoes').put(Object.assign({}, cur))).catch((e) => { falhou = true; console.warn('seguro: não abriu', e); });
    // pouco espaço livre? avisa antes de perder a gravação
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const { quota, usage } = await navigator.storage.estimate(); const livre = (quota || 0) - (usage || 0);
        if (quota && livre < 300 * 1048576) toast('⚠️ Pouco espaço no aparelho (' + Math.round(livre / 1048576) + ' MB). Apague gravações antigas.', 5000);
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
    } catch {}
  };
  window.recSafeChunk = (blob) => {
    if (!cur || falhou || !blob || !blob.size) return;
    const s = cur.sid, n = cur.n++;
    fila = fila.then(() => tx(['pedacos'], 'readwrite', (t) => t.objectStore('pedacos').add({ sid: s, n, blob, t: Date.now() })))
      .catch((e) => { if (!falhou) { falhou = true; console.warn('seguro: pedaço não salvo', e); } });
  };
  window.recSafeDone = async () => {
    const s = cur && cur.sid; cur = null; if (!s) return;
    await fila.catch(() => {}); await apagar(s);
  };
  async function apagar(sid) {
    try {
      await tx(['pedacos', 'sessoes'], 'readwrite', (t) => {
        t.objectStore('sessoes').delete(sid);
        const c = t.objectStore('pedacos').index('sid').openKeyCursor(IDBKeyRange.only(sid));
        c.onsuccess = () => { const k = c.result; if (k) { t.objectStore('pedacos').delete(k.primaryKey); k.continue(); } };
      });
    } catch (e) { console.warn('seguro: não apagou', e); }
  }
  // se o app fechar no meio, tenta mandar o último pedaço
  window.addEventListener('pagehide', () => { try { if (typeof rec !== 'undefined' && rec && rec.state === 'recording') rec.requestData(); } catch {} });

  async function recuperar() {
    let sessoes = [];
    try { sessoes = await tx(['sessoes'], 'readonly', (t) => t.objectStore('sessoes').getAll()); } catch { return; }
    for (const se of sessoes || []) {
      if (cur && se.sid === cur.sid) continue;
      let peds = [];
      try { peds = await tx(['pedacos'], 'readonly', (t) => t.objectStore('pedacos').index('sid').getAll(IDBKeyRange.only(se.sid))); } catch {}
      peds.sort((a, b) => a.n - b.n);
      if (!peds.length) { await apagar(se.sid); continue; }
      try {
        let blob = new Blob(peds.map((p) => p.blob), { type: se.mime });
        if (window.fixMp4) { try { blob = await fixMp4(blob); } catch (e) { console.warn('seguro: fixMp4', e); } }
        const seg = Math.max(1, Math.round(((peds[peds.length - 1].t || 0) - (se.inicio || 0)) / 1000)) || peds.length;
        if (window.saveHistory) await saveHistory(blob, '♻️ Recuperada · ' + (se.label || 'React'));
        await apagar(se.sid);
        logAdd('info', 'Gravação recuperada: ~' + seg + ' s, ' + (blob.size / 1048576).toFixed(1) + ' MB');
        toast('♻️ Recuperei uma gravação interrompida (~' + seg + ' s). Está em Minhas gravações.', 6000);
      } catch (e) { console.warn('seguro: não recuperou', e); }
    }
  }
  window.recSafeRecover = recuperar;

  /* ============ Diagnóstico ============ */
  function trackInfo(t) {
    if (!t) return 'nenhum';
    let st = {}; try { st = t.getSettings ? t.getSettings() : {}; } catch {}
    const p = [t.readyState, t.muted ? 'MUDO' : 'ok'];
    if (st.width) p.push(st.width + 'x' + st.height + (st.frameRate ? '@' + Math.round(st.frameRate) : ''));
    if (st.sampleRate) p.push(st.sampleRate + ' Hz');
    if ('echoCancellation' in st) p.push('anti-eco ' + (st.echoCancellation ? 'sim' : 'não'));
    if ('noiseSuppression' in st) p.push('ruído ' + (st.noiseSuppression ? 'sim' : 'não'));
    return p.join(' · ');
  }
  async function relatorio() {
    const L = [];
    L.push('Reagindo ' + VERSAO + ' · ' + new Date().toLocaleString('pt-BR'));
    L.push('Aparelho: ' + navigator.userAgent);
    L.push('Tela: ' + innerWidth + 'x' + innerHeight + ' @' + devicePixelRatio + 'x · app instalado: ' + (matchMedia('(display-mode: standalone)').matches || navigator.standalone ? 'sim' : 'não'));
    try { L.push('Câmera: ' + trackInfo(camStream && camStream.getVideoTracks()[0])); } catch {}
    try { L.push('Microfone: ' + trackInfo(micStream && micStream.getAudioTracks()[0])); } catch {}
    try { L.push('Áudio do app: ' + (ac ? ac.state + ' ' + ac.sampleRate + ' Hz' : 'não iniciado')); } catch {}
    try { L.push('Ajustes: ' + S.res + ' · ' + S.layout + ' · fone ' + (S.fone ? 'sim' : 'não') + ' · fundo ' + S.camBg); } catch {}
    try { L.push('Mídia: ' + (R.source ? R.source.type : 'nenhuma') + ' · desempenho nível ' + (window.perfLevel || 0)); } catch {}
    if (window.MediaRecorder) {
      const ms = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus'];
      L.push('Formatos de gravação: ' + ms.filter((m) => MediaRecorder.isTypeSupported(m)).map((m) => m.replace('video/', '').split(',')[0]).join(', '));
    } else L.push('Formatos de gravação: NENHUM (MediaRecorder ausente)');
    try { L.push('Última gravação: ' + (typeof rec !== 'undefined' && rec ? rec.mimeType : '—')); } catch {}
    try { if (navigator.storage && navigator.storage.estimate) { const e = await navigator.storage.estimate(); L.push('Espaço: usado ' + Math.round(e.usage / 1048576) + ' MB de ' + Math.round(e.quota / 1048576) + ' MB'); } } catch {}
    L.push('');
    L.push(log.length ? 'Últimos registros:' : 'Nenhum erro registrado ✅');
    for (const x of log.slice(-25).reverse()) L.push(new Date(x.t).toLocaleString('pt-BR').slice(0, 17) + ' [' + x.k + (x.n > 1 ? ' ×' + x.n : '') + '] ' + x.m);
    return L.join('\n');
  }
  window.diagReport = relatorio;
  function montarUI() {
    const sh = document.createElement('div'); sh.id = 'diagSheet'; sh.className = 'sheet';
    sh.innerHTML = '<div class="grab"></div><h3>🩺 Diagnóstico</h3><p class="hint">Se algo der errado, tire um print desta tela (ou toque em Copiar) e mande pro suporte.</p>'
      + '<pre id="diagTxt" style="white-space:pre-wrap;word-break:break-word;font-size:12px;line-height:1.35;max-height:52vh;overflow:auto;background:rgba(255,255,255,.06);padding:10px;border-radius:10px;user-select:text;-webkit-user-select:text"></pre>'
      + '<div class="row"><button id="diagCopy" class="sbtn primary">📋 Copiar</button><button id="diagClear" class="sbtn">🧹 Limpar registros</button></div>';
    document.body.appendChild(sh);
    const set = document.getElementById('settingsSheet');
    if (set) { const b = document.createElement('button'); b.className = 'sbtn'; b.id = 'diagBtn'; b.textContent = '🩺 Diagnóstico (versão ' + VERSAO + ')'; set.appendChild(b); b.addEventListener('click', abrir); }
    document.getElementById('diagCopy').addEventListener('click', async () => {
      const t = document.getElementById('diagTxt').textContent;
      try { await navigator.clipboard.writeText(t); toast('Copiado ✅'); } catch { toast('Segure o texto pra copiar'); }
    });
    document.getElementById('diagClear').addEventListener('click', () => { log = []; try { localStorage.removeItem(LOG_KEY); } catch {} abrir(); toast('Registros limpos'); });
  }
  async function abrir() { const sh = document.getElementById('diagSheet'); if (!sh.classList.contains('open')) openSheet('#diagSheet'); document.getElementById('diagTxt').textContent = await relatorio(); }
  window.addEventListener('load', () => { try { montarUI(); } catch (e) { console.warn('diag UI', e); } setTimeout(recuperar, 1500); });
})();
