import { test, expect } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

/* câmera e microfone falsos (os navegadores de teste não têm aparelho de verdade) */
const FAKE_MEDIA = () => {
  window.__gum = [];
  const fake = async (c) => {
    window.__gum.push(JSON.parse(JSON.stringify(c)));
    const out = [];
    if (c.video) {
      const k = document.createElement('canvas'); k.width = 640; k.height = 480; const g = k.getContext('2d'); let i = 0;
      setInterval(() => { g.fillStyle = `hsl(${(i++ * 7) % 360} 70% 50%)`; g.fillRect(0, 0, 640, 480); }, 50);
      out.push(...k.captureStream(30).getVideoTracks());
    }
    if (c.audio) {
      const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(); const d = a.createMediaStreamDestination();
      o.connect(d); o.start(); out.push(...d.stream.getAudioTracks());
    }
    return new MediaStream(out);
  };
  if (typeof MediaStream === 'undefined') return; // navegador de teste sem mídia (WebKit no Windows): app tem que abrir mesmo assim
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {} });
  navigator.mediaDevices.getUserMedia = fake;
};

let erros, temMidia;
const precisaMidia = () => test.skip(!temMidia, 'navegador de teste sem câmera/áudio (no iPhone real tem)');
test.beforeEach(async ({ page }) => {
  erros = [];
  page.on('pageerror', (e) => erros.push(e.message));
  await page.addInitScript(FAKE_MEDIA);
  await page.goto('/index.html');
  await page.waitForFunction(() => typeof startRec === 'function' && document.querySelector('#diagBtn'));
  await page.locator('#cv').click({ force: true }).catch(() => {}); // toque inicial: libera o áudio
  temMidia = await page.evaluate(() => typeof MediaStream !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext));
  if (temMidia) await page.waitForFunction(() => typeof camStream !== 'undefined' && camStream && micStream, null, { timeout: 10000 });
});
test.afterEach(() => { expect(erros, 'erros de JavaScript na página').toEqual([]); });

const podeGravar = (page) => page.evaluate(() => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && (window.AudioContext || window.webkitAudioContext)));
async function carregar(page, arquivo) {
  await page.setInputFiles('#fileMulti', path.join(FIX, arquivo));
  await page.waitForFunction(() => R.source, null, { timeout: 5000 });
}
async function gravar(page, ms) {
  await page.evaluate(() => { ensureAudio(); startRec(); if (R.source && R.source.type === 'file') vid.play().catch(() => {}); });
  await page.waitForTimeout(ms);
  await page.evaluate(() => stopRec());
  await page.waitForFunction(() => lastBlob && lastBlob.size > 0, null, { timeout: 15000 });
}

test('abre sem erros (e com câmera e microfone quando o aparelho tem)', async ({ page }) => {
  await expect(page.locator('#recBtn')).toBeVisible();
  if (!temMidia) return;
  const st = await page.evaluate(() => ({ ok: captureHealthy(), cam: !!cam.videoWidth || cam.readyState >= 1 }));
  expect(st.ok).toBe(true);
});

test('microfone pede voz natural (sem supressão de ruído e sem ganho automático)', async ({ page }) => {
  precisaMidia();
  const c = await page.evaluate(() => window.__gum.find((x) => x.audio).audio);
  expect(c.noiseSuppression).toBe(false);
  expect(c.autoGainControl).toBe(false);
});

test('vídeo da galeria: carrega, grava e salva no histórico', async ({ page }) => {
  test.skip(!(await podeGravar(page)), 'este navegador de teste não grava');
  await carregar(page, 'video.mp4');
  const antes = await page.evaluate(async () => (await hAll()).length);
  await gravar(page, 3500);
  const r = await page.evaluate(async () => ({ size: lastBlob.size, type: lastBlob.type, hist: (await hAll()).length, mime: rec.mimeType }));
  expect(r.size).toBeGreaterThan(30000);
  await expect.poll(async () => page.evaluate(async () => (await hAll()).length)).toBe(antes + 1);
  await expect(page.locator('#result')).toBeVisible();
});

test('foto da galeria aparece no quadro', async ({ page }) => {
  await carregar(page, 'foto.jpg');
  expect(await page.evaluate(() => R.source.type)).toBe('img');
  await page.waitForTimeout(600);
  // confere que a área do vídeo não está preta (a foto foi desenhada)
  const colorido = await page.evaluate(() => {
    const L = layout(cv.width, cv.height), v = L.video, d = ctx.getImageData(v.x + v.w / 2 - 20, v.y + v.h / 2 - 20, 40, 40).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4);
  });
  expect(colorido).toBeGreaterThan(60);
});

test('câmera e microfone voltam sozinhos se o sistema derrubar', async ({ page }) => {
  precisaMidia();
  await page.evaluate(() => { camStream.getVideoTracks()[0].stop(); micStream.getAudioTracks()[0].stop(); });
  await expect.poll(() => page.evaluate(() => captureHealthy()), { timeout: 8000 }).toBe(true);
});

test('gravação interrompida (app fechou) é recuperada ao abrir', async ({ page }) => {
  test.skip(!(await podeGravar(page)), 'este navegador de teste não grava');
  await carregar(page, 'video.mp4');
  await page.evaluate(() => { ensureAudio(); startRec(); vid.play().catch(() => {}); });
  await page.waitForTimeout(5500);
  await page.reload(); // "fecha" o app no meio
  await page.waitForFunction(() => typeof hAll === 'function');
  await expect.poll(async () => page.evaluate(async () => (await hAll()).some((g) => /Recuperada/.test(g.label) && g.size > 10000)), { timeout: 15000 }).toBe(true);
});

test('diagnóstico abre e mostra a versão', async ({ page }) => {
  await page.evaluate(() => openSheet('#settingsSheet'));
  await page.locator('#diagBtn').click();
  await expect(page.locator('#diagTxt')).toContainText('Reagindo v');
  await expect(page.locator('#diagTxt')).toContainText('Microfone:');
});
