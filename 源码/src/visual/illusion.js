import EffectsManager from './effects/EffectsManager.js';
import dawn from './backgrounds/01-dawn.svg';
import starry from './backgrounds/02-starry.svg';
import sakura from './backgrounds/03-sakura.svg';
import sunset from './backgrounds/04-sunset.svg';
import forest from './backgrounds/05-forest.svg';
import rainy from './backgrounds/06-rainy.svg';

const ENDPOINTS = [
  { name: '栗次元', url: 'https://t.alcy.cc/ycy' },
  { name: 'UApiPro', url: 'https://uapis.cn/api/v1/random/image?category=acg' },
  { name: '樱花', url: 'https://www.dmoe.cc/random.php' },
];
const LIGHT = [dawn, sakura, sunset, rainy];
const DARK = [starry, forest];

let stage = null;
let canvas = null;
let manager = null;
let motionQuery = null;
let mode = null;
let requestId = 0;
let swapTimer = 0;

function probeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const timer = window.setTimeout(() => { image.src = ''; reject(new Error('timeout')); }, 4200);
    image.onload = () => { window.clearTimeout(timer); resolve(url); };
    image.onerror = () => { window.clearTimeout(timer); reject(new Error('error')); };
    image.src = url;
  });
}

function localArt(next) {
  const list = next === 'night' ? DARK : LIGHT;
  return list[(Math.random() * list.length) | 0];
}

async function pickBackground(next) {
  const key = `typoras-illusion-bg-${next}`;
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) return cached;
  } catch { /* ignore quota or private mode */ }
  for (const endpoint of ENDPOINTS) {
    const url = `${endpoint.url}${endpoint.url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    try {
      const loaded = await probeImage(url);
      try { sessionStorage.setItem(key, loaded); } catch { /* ignore */ }
      return loaded;
    } catch { /* try the next source */ }
  }
  return localArt(next);
}

function photoLayer(url, state) {
  const layer = document.createElement('div');
  layer.className = `bg-photo ${state}`;
  const safe = String(url).replace(/["\\\n\r]/g, '');
  layer.style.backgroundImage = `url("${safe}")`;
  return layer;
}

function showPhoto(url) {
  const id = ++requestId;
  window.clearTimeout(swapTimer);
  const veil = stage.querySelector('.bg-veil');
  const current = stage.querySelector('.bg-photo.is-current, .bg-photo.is-leaving');
  if (!current) {
    veil.before(photoLayer(url, 'is-current'));
    return;
  }
  current.classList.remove('is-current');
  current.classList.add('is-leaving');
  const incoming = photoLayer(url, 'is-incoming');
  current.after(incoming);
  swapTimer = window.setTimeout(() => {
    if (id !== requestId || !stage) return;
    current.remove();
    incoming.classList.remove('is-incoming');
    incoming.classList.add('is-current');
  }, 640);
}

function onMotionChange() {
  manager?.setReducedMotion(motionQuery.matches);
}

function ensure(next) {
  if (stage) {
    manager?.setMode(next === 'night' ? 'night' : 'day');
    return;
  }
  stage = document.createElement('div');
  stage.className = 'bg-stage';
  stage.setAttribute('aria-hidden', 'true');
  stage.innerHTML = '<div class="bg-base"></div><div class="bg-veil"></div><div class="bg-spotlight"></div>';
  canvas = document.createElement('canvas');
  canvas.className = 'particle-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  document.body.prepend(stage);
  manager = new EffectsManager(canvas, next === 'night' ? 'night' : 'day');
  motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  manager.setReducedMotion(motionQuery.matches);
  motionQuery.addEventListener('change', onMotionChange);
}

function unmount() {
  requestId += 1;
  window.clearTimeout(swapTimer);
  motionQuery?.removeEventListener('change', onMotionChange);
  motionQuery = null;
  manager?.destroy();
  manager = null;
  stage?.remove();
  canvas?.remove();
  stage = null;
  canvas = null;
  mode = null;
}

export function syncIllusion(next) {
  if (next !== 'day' && next !== 'night') { unmount(); return; }
  const switched = mode !== next;
  mode = next;
  ensure(next);
  if (switched) pickBackground(next).then(url => { if (stage && mode === next) showPhoto(url); });
  manager?.setFocused(document.body.classList.contains('focus-mode'));
}
