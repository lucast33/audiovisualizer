/**
 * SYNESTHESIA — Main application controller.
 */
import { AudioEngine } from './audio.js';
import { MODES } from './visualizers.js';
import { PALETTES } from './palettes.js';

// ── State ──
const state = {
  palette: 'vapor',
  mode: 'sacred-geometry',
  speed: 1.0,
  bloom: 0.5,
  bgOpacity: 0.15,
  autoSwitch: true,
  time: 0,
  running: false,
};

const audio = new AudioEngine();
let currentVisualizer = null;
let canvas, ctx;
let animId = null;
let uiHideTimeout = null;
let mediaRecorder = null;
let recordedChunks = [];

// ── DOM refs ──
const $ = id => document.getElementById(id);
const landing  = $('landing');
const topBar   = $('top-bar');
const modeBar  = $('mode-bar');
const settingsPanel = $('settings-panel');

// ── Init ──
function initCanvas() {
  canvas = $('viz-canvas');
  ctx = canvas.getContext('2d');
  resize();
  window.addEventListener('resize', resize);
}

function resize() {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  canvas.style.width = window.innerWidth + 'px';
  canvas.style.height = window.innerHeight + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // Re-init visualizer on resize
  if (currentVisualizer?.init) {
    currentVisualizer.init(ctx, canvas);
  }
}

function switchMode(modeName) {
  if (!MODES[modeName]) return;
  state.mode = modeName;
  const Cls = MODES[modeName];
  currentVisualizer = new Cls();
  if (currentVisualizer.init) currentVisualizer.init(ctx, canvas);

  // Update UI
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === modeName);
  });
  $('current-mode-label').textContent = modeName.replace(/-/g, ' ');
}

// ── Render loop ──
function render(timestamp) {
  state.time = timestamp;
  audio.update();

  // Clear with trail effect
  const bg = PALETTES[state.palette]?.bg || '#0a0a1a';
  ctx.fillStyle = bg;
  ctx.globalAlpha = state.bgOpacity;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalAlpha = 1;

  // Bloom/glow
  if (state.bloom > 0) {
    ctx.shadowBlur = state.bloom * 15;
    ctx.shadowColor = PALETTES[state.palette]?.colors?.[0] || '#fff';
  }

  // Draw active visualizer
  if (currentVisualizer) {
    const audioData = {
      bands: audio.bands,
      bandSmooth: audio.bandSmooth,
      bandPeak: audio.bandPeak,
      energy: audio.energy,
      energySmooth: audio.energySmooth,
      spectralCentroid: audio.spectralCentroid,
      spectralSpread: audio.spectralSpread,
      spectralFlux: audio.spectralFlux,
      dominantFreq: audio.dominantFreq,
      isBeat: audio.isBeat,
      beatIntensity: audio.beatIntensity,
      isTransient: audio.isTransient,
      transientIntensity: audio.transientIntensity,
      bpm: audio.bpm,
      bpmConfidence: audio.bpmConfidence,
      rms: audio.rms,
      rmsSmooth: audio.rmsSmooth,
      peak: audio.peak,
      intensity: audio.intensity,
      intensitySmooth: audio.intensitySmooth,
      getFrequencyData: () => audio.getFrequencyData(),
      getWaveformData: () => audio.getWaveformData(),
      ctx: audio.ctx,
    };
    currentVisualizer.draw(ctx, canvas, audioData, state);
  }

  ctx.shadowBlur = 0;

  // Auto-switch on big drops
  if (state.autoSwitch && audio.isBeat && audio.beatIntensity > 2.5) {
    const modeNames = Object.keys(MODES);
    const current = modeNames.indexOf(state.mode);
    const next = modeNames[(current + 1) % modeNames.length];
    switchMode(next);
  }

  animId = requestAnimationFrame(render);
}

// ── Audio source handlers ──
async function startWithMic() {
  try {
    await audio.init();
    await audio.connectMicrophone();
    start('Microphone');
  } catch (e) {
    alert('Microphone access denied. Please allow microphone access and try again.');
  }
}

async function startWithFile(file) {
  try {
    await audio.init();
    await audio.connectFile(file);
    start(file.name);
  } catch (e) {
    alert('Error loading audio file: ' + e.message);
  }
}

async function startWithSystem() {
  try {
    await audio.init();
    await audio.connectSystemAudio();
    start('System Audio');
  } catch (e) {
    alert('Screen sharing cancelled or audio not available. Make sure to share a tab/window that has audio playing.');
  }
}

function start(sourceName) {
  landing.classList.add('hidden');
  topBar.classList.remove('hidden');
  modeBar.classList.remove('hidden');
  $('track-name').textContent = sourceName;
  state.running = true;
  switchMode(state.mode);
  animId = requestAnimationFrame(render);
  setupUIAutoHide();
}

function stop() {
  state.running = false;
  if (animId) cancelAnimationFrame(animId);
  audio.disconnect();
  landing.classList.remove('hidden');
  topBar.classList.add('hidden');
  modeBar.classList.add('hidden');
  settingsPanel.classList.add('hidden');

  // Clear canvas
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// ── UI auto-hide ──
function setupUIAutoHide() {
  const resetHideTimer = () => {
    document.body.classList.remove('ui-hidden');
    clearTimeout(uiHideTimeout);
    uiHideTimeout = setTimeout(() => {
      if (!settingsPanel.classList.contains('hidden')) return;
      document.body.classList.add('ui-hidden');
    }, 3000);
  };
  document.addEventListener('mousemove', resetHideTimer);
  document.addEventListener('touchstart', resetHideTimer);
  resetHideTimer();
}

// ── Screenshot & Record ──
function takeScreenshot() {
  const link = document.createElement('a');
  link.download = `synesthesia-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

function toggleRecord() {
  const btn = $('btn-record');
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
    btn.classList.remove('recording');
    btn.textContent = 'Record (R)';
    return;
  }

  const stream = canvas.captureStream(30);
  // Try to include audio
  if (audio.ctx?.destination) {
    try {
      const dest = audio.ctx.createMediaStreamDestination();
      audio.gainNode.connect(dest);
      dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
    } catch (e) {}
  }

  recordedChunks = [];
  mediaRecorder = new MediaRecorder(stream, { mimeType: 'video/webm' });
  mediaRecorder.ondataavailable = e => { if (e.data.size > 0) recordedChunks.push(e.data); };
  mediaRecorder.onstop = () => {
    const blob = new Blob(recordedChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.download = `synesthesia-${Date.now()}.webm`;
    a.href = url;
    a.click();
  };
  mediaRecorder.start();
  btn.classList.add('recording');
  btn.textContent = 'Stop (R)';
}

// ── Event bindings ──
function bindEvents() {
  // Source buttons
  $('btn-mic').addEventListener('click', startWithMic);
  $('btn-file').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', e => {
    if (e.target.files[0]) startWithFile(e.target.files[0]);
  });
  $('btn-screen').addEventListener('click', startWithSystem);

  // Top bar
  $('btn-settings').addEventListener('click', () => {
    settingsPanel.classList.toggle('hidden');
  });
  $('btn-back').addEventListener('click', stop);
  $('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  });

  // Mode buttons
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => switchMode(btn.dataset.mode));
  });

  // Palette buttons
  document.querySelectorAll('.palette-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.palette = btn.dataset.palette;
      document.querySelectorAll('.palette-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
    });
  });

  // Sliders
  const bindSlider = (id, prop, transform = v => parseFloat(v)) => {
    const el = $(id);
    const valEl = $(id + '-val');
    el.addEventListener('input', () => {
      const val = transform(el.value);
      if (valEl) valEl.textContent = val;
      if (prop === 'sensitivity') audio.sensitivity = val;
      else if (prop === 'smoothing') audio.setSmoothing(val);
      else state[prop] = val;
    });
  };

  bindSlider('sensitivity', 'sensitivity');
  bindSlider('smoothing', 'smoothing');
  bindSlider('speed', 'speed');
  bindSlider('bloom', 'bloom');
  bindSlider('bg-opacity', 'bgOpacity');

  $('auto-switch').addEventListener('change', e => { state.autoSwitch = e.target.checked; });

  $('fft-size').addEventListener('change', e => {
    audio.setFFTSize(parseInt(e.target.value));
  });

  // Actions
  $('btn-screenshot').addEventListener('click', takeScreenshot);
  $('btn-record').addEventListener('click', toggleRecord);

  // Keyboard shortcuts
  document.addEventListener('keydown', e => {
    if (!state.running) return;
    if (e.key === 's' || e.key === 'S') takeScreenshot();
    if (e.key === 'r' || e.key === 'R') toggleRecord();
    if (e.key === 'f' || e.key === 'F') {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen();
      else document.exitFullscreen();
    }
    if (e.key === 'h' || e.key === 'H') {
      topBar.classList.toggle('hidden');
      modeBar.classList.toggle('hidden');
      settingsPanel.classList.add('hidden');
    }
    if (e.key === 'Escape') {
      settingsPanel.classList.add('hidden');
    }
    // Number keys switch modes
    const modeNames = Object.keys(MODES);
    const num = parseInt(e.key);
    if (num >= 1 && num <= modeNames.length) {
      switchMode(modeNames[num - 1]);
    }
    // Arrow keys cycle modes
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const dir = e.key === 'ArrowRight' ? 1 : -1;
      const idx = modeNames.indexOf(state.mode);
      const next = (idx + dir + modeNames.length) % modeNames.length;
      switchMode(modeNames[next]);
    }
  });

  // Handle audio disconnect
  window.addEventListener('audio-disconnected', stop);
}

// ── Boot ──
initCanvas();
bindEvents();
