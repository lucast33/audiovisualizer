/**
 * VISUALIZER MODES — each is a class with init(ctx, canvas) and draw(ctx, canvas, audio, state) methods.
 * Enhanced to use deep audio analysis: transients, spectral flux, BPM, RMS, intensity, dominant freq.
 */
import { getColor, lerpPaletteColor, hexToRgba, PALETTES } from './palettes.js';

// ─────────────────────────────────────────────────
// 1. SACRED GEOMETRY
//    Rotating mandala of polygons driven by frequency bands.
//    Transients trigger geometric bursts. Spectral flux modulates line opacity.
// ─────────────────────────────────────────────────
export class SacredGeometry {
  constructor() {
    this.rotation = 0;
    this.rings = [];
    this.phase = 0;
    this.burstRings = []; // transient-triggered expanding rings
  }

  init() {
    this.rings = [];
    for (let i = 0; i < 7; i++) {
      this.rings.push({
        radius: 60 + i * 55,
        sides: 3 + i,
        rotation: 0,
        rotSpeed: (i % 2 === 0 ? 1 : -1) * (0.2 + i * 0.1),
        scale: 1,
      });
    }
    this.burstRings = [];
  }

  draw(ctx, canvas, audio, state) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const t = state.time;
    const { bands, bandSmooth, bandPeak, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralFlux, intensitySmooth, rmsSmooth } = audio;

    this.phase += 0.005 * state.speed;

    // Spawn burst ring on transients
    if (isTransient && transientIntensity > 0.3) {
      this.burstRings.push({ radius: 10, maxRadius: 200 + transientIntensity * 300, alpha: 0.8, speed: 4 + transientIntensity * 6 });
    }

    // Draw & decay burst rings
    this.burstRings = this.burstRings.filter(br => {
      br.radius += br.speed * state.speed;
      br.alpha *= 0.96;
      if (br.alpha < 0.02) return false;
      ctx.beginPath();
      ctx.arc(cx, cy, br.radius, 0, Math.PI * 2);
      ctx.strokeStyle = getColor(state.palette, 2, br.alpha * 0.5);
      ctx.lineWidth = 1 + br.alpha * 3;
      ctx.stroke();
      return true;
    });

    // Draw connecting lines between ring vertices
    ctx.lineWidth = 1;

    this.rings.forEach((ring, ri) => {
      const bandKeys = ['sub', 'bass', 'lowMid', 'mid', 'highMid', 'high', 'presence'];
      const bandVal = bandSmooth[bandKeys[ri]] || 0;
      const peakVal = bandPeak[bandKeys[ri]] || 0;

      // Spectral flux adds extra rotation speed
      ring.rotation += ring.rotSpeed * 0.01 * state.speed * (1 + bandVal * 3 + spectralFlux * 2);
      ring.scale = 1 + bandVal * 0.6;

      const r = ring.radius * ring.scale * (0.5 + energy * 0.8);
      const sides = ring.sides;
      const angleStep = (Math.PI * 2) / sides;

      // Draw polygon
      ctx.beginPath();
      const vertices = [];
      for (let i = 0; i < sides; i++) {
        const angle = ring.rotation + i * angleStep + this.phase;
        const wobble = Math.sin(t * 0.001 * state.speed + i * 0.5) * bandVal * 15;
        const px = cx + Math.cos(angle) * (r + wobble);
        const py = cy + Math.sin(angle) * (r + wobble);
        vertices.push({ x: px, y: py });
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      // Alpha modulated by spectral flux for shimmer
      const alpha = 0.3 + bandVal * 0.5 + spectralFlux * 0.3;
      ctx.strokeStyle = getColor(state.palette, ri, Math.min(1, alpha));
      ctx.lineWidth = 1 + bandVal * 2;
      ctx.stroke();

      // Peak indicator — brighter outer glow when band peaks
      if (peakVal > 0.5) {
        ctx.strokeStyle = getColor(state.palette, ri, (peakVal - 0.5) * 0.4);
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      // Inner star connections
      if (sides > 3) {
        ctx.beginPath();
        for (let i = 0; i < sides; i++) {
          const target = (i + Math.floor(sides / 2)) % sides;
          ctx.moveTo(vertices[i].x, vertices[i].y);
          ctx.lineTo(vertices[target].x, vertices[target].y);
        }
        ctx.strokeStyle = getColor(state.palette, ri + 2, alpha * 0.4);
        ctx.lineWidth = 0.5 + bandVal;
        ctx.stroke();
      }
    });

    // Center point — pulses on beat, flares on transient
    if (isBeat || isTransient) {
      const pulseR = 5 + beatIntensity * 40 + transientIntensity * 20;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pulseR);
      grad.addColorStop(0, getColor(state.palette, 0, 0.8));
      grad.addColorStop(1, getColor(state.palette, 0, 0));
      ctx.beginPath();
      ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Orbiting dots on each ring — size driven by RMS
    this.rings.forEach((ring, ri) => {
      const bandKeys = ['sub', 'bass', 'lowMid', 'mid', 'highMid', 'high', 'presence'];
      const bandVal = bandSmooth[bandKeys[ri]] || 0;
      const r = ring.radius * ring.scale * (0.5 + energy * 0.8);
      const dotAngle = ring.rotation + t * 0.0005 * state.speed;

      const dx = cx + Math.cos(dotAngle) * r;
      const dy = cy + Math.sin(dotAngle) * r;
      ctx.beginPath();
      ctx.arc(dx, dy, 2 + bandVal * 5 + rmsSmooth * 3, 0, Math.PI * 2);
      ctx.fillStyle = getColor(state.palette, ri, 0.7 + bandVal * 0.3);
      ctx.fill();
    });
  }
}


// ─────────────────────────────────────────────────
// 2. GLITCH TYPOGRAPHY
//    Floating text/characters that react to audio.
//    BPM display, transient-triggered glitch bursts, spectral-driven color shifts.
// ─────────────────────────────────────────────────
export class GlitchTypography {
  constructor() {
    this.chars = [];
    this.words = ['BASS', 'DROP', 'FREQ', 'WAVE', 'SYNC', 'BEAT', 'FLUX', 'VOID',
                  'ECHO', 'LOOP', 'RISE', 'FALL', 'PULSE', '∞', '◆', '▲', '●', '■',
                  '808', 'BPM', 'HZ', 'DB', 'FFT', 'LFO', 'VCO'];
    this.lastSpawn = 0;
    this.glitchBars = []; // horizontal glitch bars on transients
  }

  init(ctx, canvas) {
    this.chars = [];
    this.glitchBars = [];
  }

  draw(ctx, canvas, audio, state) {
    const t = state.time;
    const { bands, bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralFlux, bpm, bpmConfidence,
            rmsSmooth, intensitySmooth, dominantFreq } = audio;
    const w = canvas.width;
    const h = canvas.height;

    // Spawn transient glitch bars
    if (isTransient && transientIntensity > 0.4) {
      const count = Math.floor(transientIntensity * 5);
      for (let i = 0; i < count; i++) {
        this.glitchBars.push({
          y: Math.random() * h,
          height: 2 + Math.random() * 8,
          offset: (Math.random() - 0.5) * 40,
          life: 1,
        });
      }
    }

    // Draw glitch bars
    this.glitchBars = this.glitchBars.filter(bar => {
      bar.life -= 0.08;
      if (bar.life <= 0) return false;
      ctx.fillStyle = getColor(state.palette, 0, bar.life * 0.15);
      ctx.fillRect(bar.offset, bar.y, w, bar.height);
      return true;
    });

    // Spawn new text elements — faster when spectral flux is high
    const spawnRate = 200 / (1 + energy * 3 + spectralFlux * 5);
    if (t - this.lastSpawn > spawnRate && this.chars.length < 50) {
      const word = this.words[Math.floor(Math.random() * this.words.length)];
      this.chars.push({
        text: word,
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 2,
        vy: (Math.random() - 0.5) * 2,
        size: 14 + Math.random() * 40,
        life: 1,
        decay: 0.002 + Math.random() * 0.005,
        colorIdx: Math.floor(Math.random() * 5),
        rotation: (Math.random() - 0.5) * 0.3,
        glitchOffset: 0,
      });
      this.lastSpawn = t;
    }

    // Update and draw chars
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    this.chars = this.chars.filter(c => {
      c.life -= c.decay * state.speed;
      if (c.life <= 0) return false;

      c.x += c.vx * state.speed;
      c.y += c.vy * state.speed;

      // Glitch on beats AND transients
      if (isBeat || isTransient) {
        const intensity = isBeat ? beatIntensity : transientIntensity;
        c.glitchOffset = (Math.random() - 0.5) * 20 * intensity;
        c.rotation += (Math.random() - 0.5) * 0.2;
      } else {
        c.glitchOffset *= 0.9;
      }

      const scale = 1 + bandSmooth.bass * 0.8;
      const fontSize = c.size * scale;

      ctx.save();
      ctx.translate(c.x + c.glitchOffset, c.y);
      ctx.rotate(c.rotation);
      ctx.font = `bold ${fontSize}px "Space Mono", monospace`;

      // RGB split effect — stronger with spectral flux
      const splitAmount = energy * 4 + (isBeat ? beatIntensity * 6 : 0) + spectralFlux * 8;
      if (splitAmount > 1) {
        ctx.fillStyle = `rgba(255,0,0,${c.life * 0.3})`;
        ctx.fillText(c.text, -splitAmount, 0);
        ctx.fillStyle = `rgba(0,255,255,${c.life * 0.3})`;
        ctx.fillText(c.text, splitAmount, 0);
      }

      ctx.fillStyle = getColor(state.palette, c.colorIdx, c.life);
      ctx.fillText(c.text, 0, 0);

      // Scanline effect through text
      if (c.size > 24) {
        ctx.globalCompositeOperation = 'destination-out';
        for (let sy = -fontSize / 2; sy < fontSize / 2; sy += 4) {
          if (Math.random() > 0.7) {
            ctx.fillRect(-fontSize, sy, fontSize * 2, 1);
          }
        }
        ctx.globalCompositeOperation = 'source-over';
      }

      ctx.restore();
      return true;
    });

    // Dominant frequency readout
    const hz = Math.round(dominantFreq);
    ctx.font = `300 ${12 + energy * 8}px "Space Mono", monospace`;
    ctx.fillStyle = getColor(state.palette, 0, 0.15 + energy * 0.2);
    ctx.textAlign = 'right';
    ctx.fillText(`${hz} Hz`, w - 30, h - 30);

    // BPM display
    if (bpm > 0 && bpmConfidence > 0.3) {
      ctx.font = `700 ${16 + bpmConfidence * 10}px "Space Mono", monospace`;
      ctx.fillStyle = getColor(state.palette, 1, 0.15 + bpmConfidence * 0.4);
      ctx.textAlign = 'left';
      ctx.fillText(`${bpm} BPM`, 30, h - 30);
    }

    // Intensity meter — thin line across bottom
    ctx.fillStyle = getColor(state.palette, 1, 0.1 + intensitySmooth * 0.2);
    ctx.fillRect(0, h - 3, w * intensitySmooth, 3);

    // RMS bar on left edge
    const rmsH = rmsSmooth * h * 0.5;
    ctx.fillStyle = getColor(state.palette, 2, 0.08);
    ctx.fillRect(0, h - rmsH, 3, rmsH);
  }
}


// ─────────────────────────────────────────────────
// 3. PARTICLE FLOW
//    Particles forming a fluid field driven by audio.
//    Transients create radial shockwaves. Intensity controls field turbulence.
// ─────────────────────────────────────────────────
export class ParticleFlow {
  constructor() {
    this.particles = [];
    this.fieldAngle = 0;
    this.shockwaves = [];
  }

  init(ctx, canvas) {
    this.particles = [];
    this.shockwaves = [];
    const count = Math.min(1500, Math.floor(canvas.width * canvas.height / 800));
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: 0, vy: 0,
        size: 1 + Math.random() * 2,
        life: Math.random(),
        colorIdx: Math.floor(Math.random() * 5),
      });
    }
  }

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralFlux, intensitySmooth, rmsSmooth } = audio;
    const freq = audio.getFrequencyData();

    this.fieldAngle += 0.002 * state.speed;

    // Spawn shockwave on transients
    if (isTransient && transientIntensity > 0.5) {
      this.shockwaves.push({ x: w / 2, y: h / 2, radius: 5, speed: 8 + transientIntensity * 10, alpha: 0.6 });
    }

    // Intensity-modulated field turbulence
    const turbulence = 0.003 + intensitySmooth * 0.005;

    // Flow field based on audio
    const getFieldAngle = (x, y) => {
      const n1 = Math.sin(x * turbulence + this.fieldAngle) * Math.cos(y * turbulence * 0.7);
      const n2 = Math.cos((x + y) * turbulence * 0.5 + bandSmooth.mid * 3);
      const n3 = spectralFlux > 0.1 ? Math.sin((x - y) * 0.002 + this.fieldAngle * 3) * spectralFlux : 0;
      return (n1 + n2 + n3) * Math.PI + bandSmooth.bass * Math.sin(this.fieldAngle * 2);
    };

    this.particles.forEach(p => {
      const angle = getFieldAngle(p.x, p.y);
      const speed = (0.5 + energy * 3) * state.speed;

      p.vx += Math.cos(angle) * speed * 0.3;
      p.vy += Math.sin(angle) * speed * 0.3;

      // Damping — less at high intensity for wilder motion
      const damp = 0.95 - intensitySmooth * 0.03;
      p.vx *= damp;
      p.vy *= damp;

      // Beat burst
      if (isBeat) {
        const dx = p.x - w / 2;
        const dy = p.y - h / 2;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        p.vx += (dx / dist) * beatIntensity * 3;
        p.vy += (dy / dist) * beatIntensity * 3;
      }

      // Shockwave push
      this.shockwaves.forEach(sw => {
        const dx = p.x - sw.x;
        const dy = p.y - sw.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const ringDist = Math.abs(dist - sw.radius);
        if (ringDist < 30) {
          const force = (1 - ringDist / 30) * sw.alpha * 3;
          p.vx += (dx / (dist + 1)) * force;
          p.vy += (dy / (dist + 1)) * force;
        }
      });

      p.x += p.vx;
      p.y += p.vy;

      // Wrap
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h;
      if (p.y > h) p.y = 0;

      // Draw — RMS affects brightness
      const freqIdx = Math.floor((p.x / w) * freq.length);
      const freqVal = freq[freqIdx] || 0;
      const alpha = 0.2 + freqVal * 0.6 + rmsSmooth * 0.3;
      const size = p.size * (1 + freqVal * 2);

      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fillStyle = lerpPaletteColor(state.palette, p.x / w, alpha);
      ctx.fill();
    });

    // Update & draw shockwaves
    this.shockwaves = this.shockwaves.filter(sw => {
      sw.radius += sw.speed * state.speed;
      sw.alpha *= 0.97;
      if (sw.alpha < 0.02) return false;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.strokeStyle = getColor(state.palette, 0, sw.alpha * 0.4);
      ctx.lineWidth = 2;
      ctx.stroke();
      return true;
    });

    // Draw connecting lines between nearby particles (sparse)
    if (energy > 0.3) {
      ctx.lineWidth = 0.5;
      const step = Math.max(1, Math.floor(this.particles.length / 200));
      for (let i = 0; i < this.particles.length; i += step) {
        const p = this.particles[i];
        for (let j = i + step; j < Math.min(i + step * 5, this.particles.length); j += step) {
          const q = this.particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = dx * dx + dy * dy;
          if (dist < 2500) {
            const alpha = (1 - dist / 2500) * energy * 0.3;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = lerpPaletteColor(state.palette, p.x / w, alpha);
            ctx.stroke();
          }
        }
      }
    }
  }
}


// ─────────────────────────────────────────────────
// 4. RETRO GRID
//    80s-style perspective grid with mountains/terrain driven by waveform.
//    BPM pulses the sun. Intensity drives star brightness. Transients flash horizon.
// ─────────────────────────────────────────────────
export class RetroGrid {
  constructor() {
    this.scrollOffset = 0;
    this.sunPulse = 0;
    this.horizonFlash = 0;
  }

  init() {}

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, intensitySmooth, rmsSmooth, bpm, bpmConfidence } = audio;
    const wave = audio.getWaveformData();
    const freq = audio.getFrequencyData();

    this.scrollOffset += (1 + bandSmooth.bass * 5) * state.speed;
    if (isBeat) this.sunPulse = beatIntensity;
    else this.sunPulse *= 0.95;

    if (isTransient) this.horizonFlash = transientIntensity;
    else this.horizonFlash *= 0.9;

    // Sun — breathes with intensity
    const sunY = h * 0.32;
    const sunR = 80 + this.sunPulse * 30 + energy * 20 + intensitySmooth * 15;
    const sunGrad = ctx.createRadialGradient(w / 2, sunY, sunR * 0.1, w / 2, sunY, sunR);
    sunGrad.addColorStop(0, getColor(state.palette, 0, 0.9));
    sunGrad.addColorStop(0.5, getColor(state.palette, 1, 0.4));
    sunGrad.addColorStop(1, getColor(state.palette, 2, 0));
    ctx.beginPath();
    ctx.arc(w / 2, sunY, sunR, 0, Math.PI * 2);
    ctx.fillStyle = sunGrad;
    ctx.fill();

    // Horizontal sun lines (retro stripe effect)
    ctx.save();
    ctx.beginPath();
    ctx.arc(w / 2, sunY, sunR * 0.95, 0, Math.PI * 2);
    ctx.clip();
    const stripeCount = 8;
    for (let i = 0; i < stripeCount; i++) {
      const sy = sunY - sunR + (sunR * 2 / stripeCount) * i + (sunR / stripeCount);
      const stripeH = 2 + i * 1.5;
      ctx.fillStyle = PALETTES[state.palette]?.bg || '#0a0a1a';
      ctx.fillRect(w / 2 - sunR, sy, sunR * 2, stripeH);
    }
    ctx.restore();

    // Horizon line — flashes on transients
    const horizonY = h * 0.55;
    ctx.strokeStyle = getColor(state.palette, 0, 0.4 + this.horizonFlash * 0.5);
    ctx.lineWidth = 1 + this.horizonFlash * 3;
    ctx.beginPath();
    ctx.moveTo(0, horizonY);
    ctx.lineTo(w, horizonY);
    ctx.stroke();

    // Perspective grid lines (vertical)
    const gridLines = 24;
    const vanishX = w / 2;
    ctx.lineWidth = 1;
    for (let i = -gridLines / 2; i <= gridLines / 2; i++) {
      const baseX = vanishX + i * (w / gridLines);
      const alpha = 0.1 + Math.abs(bandSmooth.mid) * 0.3;
      ctx.strokeStyle = getColor(state.palette, 2, alpha);
      ctx.beginPath();
      ctx.moveTo(vanishX, horizonY);
      ctx.lineTo(baseX + (baseX - vanishX) * 2, h);
      ctx.stroke();
    }

    // Horizontal grid lines with perspective
    const hLines = 20;
    for (let i = 0; i < hLines; i++) {
      const t = i / hLines;
      const y = horizonY + (h - horizonY) * (t * t);
      const offset = (this.scrollOffset * (t * t * 10)) % ((h - horizonY) / hLines * 2);
      const yOff = y + offset;
      if (yOff > horizonY && yOff < h) {
        const alpha = t * (0.15 + energy * 0.2);
        ctx.strokeStyle = getColor(state.palette, 2, alpha);
        ctx.lineWidth = 0.5 + t;
        ctx.beginPath();
        ctx.moveTo(0, yOff);
        ctx.lineTo(w, yOff);
        ctx.stroke();
      }
    }

    // Waveform mountains along horizon
    if (wave.length > 0) {
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      const step = w / wave.length;
      for (let i = 0; i < wave.length; i++) {
        const amplitude = 30 + energy * 60 + rmsSmooth * 30;
        const y = horizonY - Math.abs(wave[i]) * amplitude;
        ctx.lineTo(i * step, y);
      }
      ctx.lineTo(w, horizonY);
      ctx.closePath();

      const mountainGrad = ctx.createLinearGradient(0, horizonY - 100, 0, horizonY);
      mountainGrad.addColorStop(0, getColor(state.palette, 0, 0.5 + energy * 0.3));
      mountainGrad.addColorStop(1, getColor(state.palette, 1, 0.1));
      ctx.fillStyle = mountainGrad;
      ctx.fill();

      ctx.strokeStyle = getColor(state.palette, 0, 0.7);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      for (let i = 0; i < wave.length; i++) {
        const amplitude = 30 + energy * 60 + rmsSmooth * 30;
        const y = horizonY - Math.abs(wave[i]) * amplitude;
        ctx.lineTo(i * step, y);
      }
      ctx.stroke();
    }

    // Stars above horizon — intensity drives brightness
    const starCount = 30;
    for (let i = 0; i < starCount; i++) {
      const sx = ((i * 7919 + 31) % w);
      const sy = ((i * 6271 + 17) % (horizonY - 20)) + 10;
      const flicker = Math.sin(state.time * 0.003 + i) * 0.3 + 0.5 + intensitySmooth * 0.3;
      const freqIdx = i % freq.length;
      const sz = 1 + (freq[freqIdx] || 0) * 3;
      ctx.beginPath();
      ctx.arc(sx, sy, sz, 0, Math.PI * 2);
      ctx.fillStyle = getColor(state.palette, i % 5, flicker);
      ctx.fill();
    }

    // BPM overlay top-right
    if (bpm > 0 && bpmConfidence > 0.3) {
      ctx.font = `700 12px "Space Mono", monospace`;
      ctx.fillStyle = getColor(state.palette, 0, 0.2 + bpmConfidence * 0.3);
      ctx.textAlign = 'right';
      ctx.fillText(`${bpm} BPM`, w - 20, 30);
    }
  }
}


// ─────────────────────────────────────────────────
// 5. LIQUID MIRROR
//    Symmetric, mirrored blob shapes with refraction-like effects.
//    Spectral spread modulates blob complexity. Transients ripple layers.
// ─────────────────────────────────────────────────
export class LiquidMirror {
  constructor() {
    this.phase = 0;
    this.layers = [];
    this.ripples = [];
  }

  init() {
    this.layers = [];
    this.ripples = [];
    for (let i = 0; i < 5; i++) {
      this.layers.push({
        points: 6 + i * 2,
        baseRadius: 50 + i * 45,
        speed: 0.3 + i * 0.15,
        phaseOffset: i * 1.2,
      });
    }
  }

  draw(ctx, canvas, audio, state) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const { bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralSpread, spectralFlux, intensitySmooth } = audio;
    const freq = audio.getFrequencyData();

    this.phase += 0.008 * state.speed;

    // Spawn ripples on transients
    if (isTransient && transientIntensity > 0.3) {
      this.ripples.push({ radius: 5, alpha: 0.6, speed: 3 + transientIntensity * 5 });
    }

    // Draw mirrored blobs
    this.layers.forEach((layer, li) => {
      const bandKeys = ['bass', 'lowMid', 'mid', 'highMid', 'high'];
      const bandVal = bandSmooth[bandKeys[li % bandKeys.length]] || 0;
      // Spectral spread adds more vertex wobble (complexity)
      const complexity = 1 + spectralSpread * 3;
      const points = layer.points;
      const angleStep = (Math.PI * 2) / points;

      // Generate blob vertices
      const vertices = [];
      for (let i = 0; i < points; i++) {
        const angle = i * angleStep + this.phase * layer.speed;
        const freqIdx = Math.floor((i / points) * freq.length * 0.5);
        const freqVal = freq[freqIdx] || 0;
        const r = layer.baseRadius * (0.6 + energy * 0.8) +
                  Math.sin(angle * 3 * complexity + this.phase + layer.phaseOffset) * 20 * (1 + bandVal) +
                  freqVal * 50;
        vertices.push({
          x: cx + Math.cos(angle) * r,
          y: cy + Math.sin(angle) * r,
        });
      }

      // Draw smooth blob with bezier curves
      const drawBlob = (offsetX = 0, scaleX = 1) => {
        ctx.beginPath();
        for (let i = 0; i < vertices.length; i++) {
          const curr = vertices[i];
          const next = vertices[(i + 1) % vertices.length];
          const cpx = (curr.x + next.x) / 2;
          const cpy = (curr.y + next.y) / 2;
          if (i === 0) {
            const prev = vertices[vertices.length - 1];
            ctx.moveTo((prev.x + curr.x) / 2 * scaleX + offsetX * (1 - scaleX), (prev.y + curr.y) / 2);
          }
          ctx.quadraticCurveTo(
            curr.x * scaleX + offsetX * (1 - scaleX),
            curr.y,
            cpx * scaleX + offsetX * (1 - scaleX),
            cpy
          );
        }
        ctx.closePath();
      };

      const alpha = 0.1 + bandVal * 0.3 + spectralFlux * 0.2;

      // Main blob
      drawBlob();
      ctx.strokeStyle = getColor(state.palette, li, Math.min(1, alpha + 0.2));
      ctx.lineWidth = 1 + bandVal * 2;
      ctx.stroke();

      // Mirrored (horizontal flip)
      drawBlob(cx * 2, -1);
      ctx.strokeStyle = getColor(state.palette, li + 1, alpha * 0.6);
      ctx.lineWidth = 0.5 + bandVal;
      ctx.stroke();

      // Fill inner layers
      if (li < 2) {
        drawBlob();
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, layer.baseRadius * 1.5);
        grad.addColorStop(0, getColor(state.palette, li, 0.08 + bandVal * 0.1));
        grad.addColorStop(1, getColor(state.palette, li + 1, 0));
        ctx.fillStyle = grad;
        ctx.fill();
      }
    });

    // Draw & decay ripples
    this.ripples = this.ripples.filter(rp => {
      rp.radius += rp.speed * state.speed;
      rp.alpha *= 0.96;
      if (rp.alpha < 0.02) return false;
      ctx.beginPath();
      ctx.arc(cx, cy, rp.radius, 0, Math.PI * 2);
      ctx.strokeStyle = getColor(state.palette, 2, rp.alpha * 0.3);
      ctx.lineWidth = 1;
      ctx.stroke();
      return true;
    });

    // Beat flash ring
    if (isBeat) {
      ctx.beginPath();
      ctx.arc(cx, cy, 20 + beatIntensity * 200, 0, Math.PI * 2);
      ctx.strokeStyle = getColor(state.palette, 0, 0.3 * beatIntensity);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Intensity glow at center
    if (intensitySmooth > 0.2) {
      const glowR = 30 + intensitySmooth * 80;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
      grad.addColorStop(0, getColor(state.palette, 0, intensitySmooth * 0.15));
      grad.addColorStop(1, getColor(state.palette, 0, 0));
      ctx.beginPath();
      ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }
  }
}


// ─────────────────────────────────────────────────
// 6. KALEIDOSCOPE
//    Real-time kaleidoscope of mirrored frequency segments.
//    Transients create flash bursts. Spectral flux warps segment shapes.
// ─────────────────────────────────────────────────
export class Kaleidoscope {
  constructor() {
    this.segments = 8;
    this.rotation = 0;
    this.flashAlpha = 0;
  }

  init(ctx, canvas) {}

  draw(ctx, canvas, audio, state) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const { bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralFlux, intensitySmooth } = audio;
    const freq = audio.getFrequencyData();

    this.rotation += 0.003 * state.speed * (1 + bandSmooth.bass * 2);

    // Transient flash
    if (isTransient) this.flashAlpha = transientIntensity * 0.3;
    else this.flashAlpha *= 0.9;

    const segments = this.segments;
    const segAngle = (Math.PI * 2) / segments;

    // Draw one segment, then replicate with rotation + mirror
    for (let s = 0; s < segments; s++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.rotation + s * segAngle);
      if (s % 2 === 1) ctx.scale(1, -1);

      // Draw frequency-driven shapes in this segment
      const maxR = Math.min(cx, cy) * 0.9;
      const barCount = Math.min(freq.length, 64);

      for (let i = 0; i < barCount; i++) {
        const t = i / barCount;
        const r = 20 + t * maxR;
        const val = freq[Math.floor(t * freq.length)] || 0;
        // Spectral flux warps position
        const fluxWarp = spectralFlux * Math.sin(t * Math.PI * 4 + state.time * 0.003) * 10;
        const angle = (t * segAngle * 0.8) - segAngle * 0.4;
        const len = val * 80 + 2;

        const x = Math.cos(angle) * (r + fluxWarp);
        const y = Math.sin(angle) * (r + fluxWarp);

        // Draw as small shapes instead of bars
        const size = 1 + val * 6;
        ctx.fillStyle = lerpPaletteColor(state.palette, t, 0.3 + val * 0.7);

        if (i % 3 === 0) {
          ctx.beginPath();
          ctx.arc(x, y, size, 0, Math.PI * 2);
          ctx.fill();
        } else if (i % 3 === 1) {
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(Math.PI / 4 + state.time * 0.001);
          ctx.fillRect(-size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
          ctx.strokeStyle = lerpPaletteColor(state.palette, t, 0.2 + val * 0.5);
          ctx.lineWidth = 0.5 + val * 2;
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // Center ornament — intensity-reactive
    const centerR = 15 + energy * 25 + intensitySmooth * 10;
    for (let ring = 3; ring >= 0; ring--) {
      const r = centerR * (ring / 3) + 5;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = getColor(state.palette, ring, 0.15 + energy * 0.15);
      ctx.fill();
      ctx.strokeStyle = getColor(state.palette, ring, 0.3);
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }

    // Flash overlay on transients
    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = getColor(state.palette, 0, this.flashAlpha);
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
}


// ─────────────────────────────────────────────────
// 7. WAVEFORM TERRAIN
//    3D-ish terrain made of stacked waveforms scrolling toward camera.
//    RMS controls amplitude. Spectral flux adds color variation. Transients flash front row.
// ─────────────────────────────────────────────────
export class WaveformTerrain {
  constructor() {
    this.rows = [];
    this.maxRows = 60;
    this.frontFlash = 0;
  }

  init() {
    this.rows = [];
    this.frontFlash = 0;
  }

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, rmsSmooth, spectralFlux,
            isTransient, transientIntensity, intensitySmooth } = audio;
    const wave = audio.getWaveformData();

    if (isTransient) this.frontFlash = transientIntensity;
    else this.frontFlash *= 0.9;

    // Push new row
    if (wave.length > 0) {
      const rowLen = 128;
      const row = new Float32Array(rowLen);
      const step = wave.length / rowLen;
      for (let i = 0; i < rowLen; i++) {
        row[i] = wave[Math.floor(i * step)];
      }
      this.rows.unshift(row);
      if (this.rows.length > this.maxRows) this.rows.pop();
    }

    // Draw terrain rows back-to-front
    const startY = h * 0.25;
    const endY = h * 0.95;
    const rowSpacing = (endY - startY) / this.maxRows;

    for (let r = this.rows.length - 1; r >= 0; r--) {
      const row = this.rows[r];
      const y = startY + r * rowSpacing;
      const perspective = r / this.maxRows;
      const spread = 0.3 + (1 - perspective) * 0.7;
      const xStart = w * (0.5 - spread / 2);
      const xEnd = w * (0.5 + spread / 2);
      // RMS drives amplitude for punchier response
      const amplitude = (20 + energy * 60 + rmsSmooth * 40) * (1 - perspective * 0.7);

      ctx.beginPath();
      ctx.moveTo(xStart, y);

      for (let i = 0; i < row.length; i++) {
        const t = i / (row.length - 1);
        const x = xStart + t * (xEnd - xStart);
        const val = row[i] * amplitude;
        ctx.lineTo(x, y - val);
      }

      ctx.lineTo(xEnd, y);
      ctx.lineTo(xStart, y);
      ctx.closePath();

      // Fill with depth-based color
      const depth = 1 - perspective;
      ctx.fillStyle = PALETTES[state.palette]?.bg || '#0a0a1a';
      ctx.fill();

      // Spectral flux shifts hue position for color variation
      const hueShift = spectralFlux * 0.3;
      const strokeAlpha = 0.05 + depth * 0.5;
      ctx.strokeStyle = lerpPaletteColor(state.palette, (perspective + hueShift) % 1, strokeAlpha);
      ctx.lineWidth = 0.5 + depth * 1.5;
      ctx.stroke();
    }

    // Front waveform highlight — flashes on transients
    if (this.rows.length > 0) {
      const row = this.rows[0];
      const y = startY;
      const amplitude = 20 + energy * 80 + rmsSmooth * 40;

      ctx.beginPath();
      for (let i = 0; i < row.length; i++) {
        const t = i / (row.length - 1);
        const x = w * 0.15 + t * w * 0.7;
        const val = row[i] * amplitude;
        if (i === 0) ctx.moveTo(x, y - val);
        else ctx.lineTo(x, y - val);
      }
      const alpha = 0.8 + this.frontFlash * 0.2;
      ctx.strokeStyle = getColor(state.palette, 0, Math.min(1, alpha));
      ctx.lineWidth = 2 + this.frontFlash * 2;
      ctx.stroke();

      // Glow
      ctx.shadowColor = getColor(state.palette, 0, 0.5);
      ctx.shadowBlur = 10 * state.bloom + this.frontFlash * 8;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Intensity indicator — subtle gradient at top
    if (intensitySmooth > 0.3) {
      const grad = ctx.createLinearGradient(0, 0, 0, h * 0.15);
      grad.addColorStop(0, getColor(state.palette, 0, (intensitySmooth - 0.3) * 0.15));
      grad.addColorStop(1, 'transparent');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h * 0.15);
    }
  }
}


// ─────────────────────────────────────────────────
// 8. ASCII DIMENSION
//    Scene rendered as ASCII characters driven by audio.
//    Transients cause full-screen character scramble. BPM/RMS shown as data overlays.
// ─────────────────────────────────────────────────
export class ASCIIDimension {
  constructor() {
    this.chars = ' .:-=+*#%@'.split('');
    this.grid = [];
    this.phase = 0;
    this.scrambleIntensity = 0;
  }

  init() {
    this.grid = [];
    this.scrambleIntensity = 0;
  }

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, isBeat, beatIntensity,
            isTransient, transientIntensity, spectralFlux, spectralSpread,
            rmsSmooth, bpm, bpmConfidence, intensitySmooth, dominantFreq } = audio;
    const freq = audio.getFrequencyData();
    const wave = audio.getWaveformData();

    this.phase += 0.01 * state.speed;

    // Transient scramble
    if (isTransient) this.scrambleIntensity = transientIntensity;
    else this.scrambleIntensity *= 0.92;

    const cellSize = 14;
    const cols = Math.floor(w / cellSize);
    const rows = Math.floor(h / cellSize);

    ctx.font = `${cellSize}px "Space Mono", "Courier New", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const x = col * cellSize + cellSize / 2;
        const y = row * cellSize + cellSize / 2;

        const nx = col / cols;
        const ny = row / rows;

        const dx = nx - 0.5;
        const dy = ny - 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);

        const freqIdx = Math.floor(nx * freq.length);
        const freqVal = freq[freqIdx] || 0;
        const waveIdx = Math.floor(nx * wave.length);
        const waveVal = wave.length > 0 ? Math.abs(wave[waveIdx]) : 0;

        // Combine patterns — spectral spread adds more pattern variety
        const ring = Math.sin(dist * 15 - this.phase * 3 + bandSmooth.bass * 5) * 0.5 + 0.5;
        const spiral = Math.sin(angle * (4 + spectralSpread * 8) + dist * 10 - this.phase * 2) * 0.5 + 0.5;
        const column = freqVal;
        const rowWave = Math.abs(Math.sin(ny * Math.PI * 3 + this.phase + bandSmooth.mid * 3));

        let val = ring * bandSmooth.bass * 1.5 +
                  spiral * bandSmooth.mid * 1.2 +
                  column * 0.5 +
                  rowWave * bandSmooth.high * 0.8 +
                  spectralFlux * 0.3; // spectral flux adds global brightness

        val = Math.min(1, val * (0.5 + energy));

        // Beat flash
        if (isBeat && dist < 0.2 * beatIntensity) {
          val = 1;
        }

        // Transient scramble — randomly boost chars
        if (this.scrambleIntensity > 0.1 && Math.random() < this.scrambleIntensity * 0.15) {
          val = Math.random();
        }

        // Pick character
        const charIdx = Math.min(this.chars.length - 1, Math.floor(val * this.chars.length));
        const char = this.chars[charIdx];

        if (char === ' ') continue;

        ctx.fillStyle = lerpPaletteColor(state.palette, (nx + dist + this.phase * 0.1) % 1, 0.3 + val * 0.7);
        ctx.fillText(char, x, y);
      }
    }

    // Overlay: scanning line
    const scanY = ((state.time * 0.1 * state.speed) % h);
    ctx.fillStyle = getColor(state.palette, 0, 0.05);
    ctx.fillRect(0, scanY - 1, w, 2);

    // Data overlays — terminal aesthetic
    ctx.font = `10px "Space Mono", monospace`;
    ctx.textAlign = 'left';
    ctx.fillStyle = getColor(state.palette, 0, 0.2 + rmsSmooth * 0.2);

    // RMS meter as ASCII bar
    const rmsBarLen = Math.floor(rmsSmooth * 20);
    const rmsBar = '[' + '█'.repeat(rmsBarLen) + '░'.repeat(20 - rmsBarLen) + ']';
    ctx.fillText(`RMS ${rmsBar} ${(rmsSmooth * 100).toFixed(0)}%`, 10, 20);

    // BPM
    if (bpm > 0 && bpmConfidence > 0.3) {
      ctx.fillText(`BPM: ${bpm} (${(bpmConfidence * 100).toFixed(0)}%)`, 10, 36);
    }

    // Dominant frequency
    ctx.fillText(`FREQ: ${Math.round(dominantFreq)} Hz`, 10, 52);

    // Intensity
    const intBarLen = Math.floor(intensitySmooth * 20);
    const intBar = '[' + '█'.repeat(intBarLen) + '░'.repeat(20 - intBarLen) + ']';
    ctx.fillText(`INT  ${intBar}`, 10, 68);
  }
}


// ─────────────────────────────────────────────────
// Export all modes
// ─────────────────────────────────────────────────
export const MODES = {
  'sacred-geometry': SacredGeometry,
  'glitch-typography': GlitchTypography,
  'particle-flow': ParticleFlow,
  'retro-grid': RetroGrid,
  'liquid-mirror': LiquidMirror,
  'kaleidoscope': Kaleidoscope,
  'waveform-terrain': WaveformTerrain,
  'ascii-dimension': ASCIIDimension,
};
