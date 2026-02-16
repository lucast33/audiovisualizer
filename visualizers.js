/**
 * VISUALIZER MODES — each is a class with init(ctx, canvas) and draw(ctx, canvas, audio, state) methods.
 */
import { getColor, lerpPaletteColor, hexToRgba, PALETTES } from './palettes.js';

// ─────────────────────────────────────────────────
// 1. SACRED GEOMETRY
//    Rotating mandala of polygons driven by frequency bands.
//    Bass = outer ring rotation, mids = inner ring scale, highs = line density.
// ─────────────────────────────────────────────────
export class SacredGeometry {
  constructor() {
    this.rotation = 0;
    this.rings = [];
    this.phase = 0;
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
  }

  draw(ctx, canvas, audio, state) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const t = state.time;
    const { bands, bandSmooth, energy, isBeat, beatIntensity } = audio;

    this.phase += 0.005 * state.speed;

    // Draw connecting lines between ring vertices
    ctx.lineWidth = 1;

    this.rings.forEach((ring, ri) => {
      const bandKeys = ['sub', 'bass', 'lowMid', 'mid', 'highMid', 'high', 'presence'];
      const bandVal = bandSmooth[bandKeys[ri]] || 0;

      ring.rotation += ring.rotSpeed * 0.01 * state.speed * (1 + bandVal * 3);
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

      const alpha = 0.3 + bandVal * 0.7;
      ctx.strokeStyle = getColor(state.palette, ri, alpha);
      ctx.lineWidth = 1 + bandVal * 2;
      ctx.stroke();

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

    // Center point — pulses on beat
    if (isBeat) {
      const pulseR = 5 + beatIntensity * 40;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, pulseR);
      grad.addColorStop(0, getColor(state.palette, 0, 0.8));
      grad.addColorStop(1, getColor(state.palette, 0, 0));
      ctx.beginPath();
      ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Orbiting dots on each ring
    this.rings.forEach((ring, ri) => {
      const bandKeys = ['sub', 'bass', 'lowMid', 'mid', 'highMid', 'high', 'presence'];
      const bandVal = bandSmooth[bandKeys[ri]] || 0;
      const r = ring.radius * ring.scale * (0.5 + energy * 0.8);
      const dotAngle = ring.rotation + t * 0.0005 * state.speed;

      const dx = cx + Math.cos(dotAngle) * r;
      const dy = cy + Math.sin(dotAngle) * r;
      ctx.beginPath();
      ctx.arc(dx, dy, 2 + bandVal * 5, 0, Math.PI * 2);
      ctx.fillStyle = getColor(state.palette, ri, 0.7 + bandVal * 0.3);
      ctx.fill();
    });
  }
}


// ─────────────────────────────────────────────────
// 2. GLITCH TYPOGRAPHY
//    Floating text/characters that react to audio — scale, offset, color shift.
// ─────────────────────────────────────────────────
export class GlitchTypography {
  constructor() {
    this.chars = [];
    this.words = ['BASS', 'DROP', 'FREQ', 'WAVE', 'SYNC', 'BEAT', 'FLUX', 'VOID',
                  'ECHO', 'LOOP', 'RISE', 'FALL', 'PULSE', '∞', '◆', '▲', '●', '■',
                  '808', 'BPM', 'HZ', 'DB', 'FFT', 'LFO', 'VCO'];
    this.lastSpawn = 0;
  }

  init(ctx, canvas) {
    this.chars = [];
  }

  draw(ctx, canvas, audio, state) {
    const t = state.time;
    const { bands, bandSmooth, energy, isBeat, beatIntensity } = audio;
    const w = canvas.width;
    const h = canvas.height;

    // Spawn new text elements
    if (t - this.lastSpawn > 200 / (1 + energy * 3) && this.chars.length < 40) {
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

      // Glitch on beats
      if (isBeat) {
        c.glitchOffset = (Math.random() - 0.5) * 20 * beatIntensity;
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

      // RGB split effect
      const splitAmount = energy * 4 + (isBeat ? beatIntensity * 6 : 0);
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

    // Big frequency readout
    const hz = Math.round(audio.spectralCentroid * (audio.ctx?.sampleRate || 44100) / 2);
    ctx.font = `300 ${12 + energy * 8}px "Space Mono", monospace`;
    ctx.fillStyle = getColor(state.palette, 0, 0.15 + energy * 0.2);
    ctx.textAlign = 'right';
    ctx.fillText(`${hz} Hz`, w - 30, h - 30);

    // Energy bar across bottom
    ctx.fillStyle = getColor(state.palette, 1, 0.1);
    ctx.fillRect(0, h - 3, w * energy, 3);
  }
}


// ─────────────────────────────────────────────────
// 3. PARTICLE FLOW
//    Thousands of particles forming a fluid field driven by audio.
// ─────────────────────────────────────────────────
export class ParticleFlow {
  constructor() {
    this.particles = [];
    this.fieldAngle = 0;
  }

  init(ctx, canvas) {
    this.particles = [];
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
    const { bandSmooth, energy, isBeat, beatIntensity } = audio;
    const freq = audio.getFrequencyData();

    this.fieldAngle += 0.002 * state.speed;

    // Flow field based on audio
    const fieldScale = 0.003;
    const getFieldAngle = (x, y) => {
      const n1 = Math.sin(x * fieldScale + this.fieldAngle) * Math.cos(y * fieldScale * 0.7);
      const n2 = Math.cos((x + y) * fieldScale * 0.5 + bandSmooth.mid * 3);
      return (n1 + n2) * Math.PI + bandSmooth.bass * Math.sin(this.fieldAngle * 2);
    };

    this.particles.forEach(p => {
      const angle = getFieldAngle(p.x, p.y);
      const speed = (0.5 + energy * 3) * state.speed;

      p.vx += Math.cos(angle) * speed * 0.3;
      p.vy += Math.sin(angle) * speed * 0.3;

      // Damping
      p.vx *= 0.95;
      p.vy *= 0.95;

      // Beat burst
      if (isBeat) {
        const dx = p.x - w / 2;
        const dy = p.y - h / 2;
        const dist = Math.sqrt(dx * dx + dy * dy) + 1;
        p.vx += (dx / dist) * beatIntensity * 3;
        p.vy += (dy / dist) * beatIntensity * 3;
      }

      p.x += p.vx;
      p.y += p.vy;

      // Wrap
      if (p.x < 0) p.x = w;
      if (p.x > w) p.x = 0;
      if (p.y < 0) p.y = h;
      if (p.y > h) p.y = 0;

      // Draw
      const freqIdx = Math.floor((p.x / w) * freq.length);
      const freqVal = freq[freqIdx] || 0;
      const alpha = 0.2 + freqVal * 0.6 + energy * 0.2;
      const size = p.size * (1 + freqVal * 2);

      ctx.beginPath();
      ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
      ctx.fillStyle = lerpPaletteColor(state.palette, p.x / w, alpha);
      ctx.fill();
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
// ─────────────────────────────────────────────────
export class RetroGrid {
  constructor() {
    this.scrollOffset = 0;
    this.sunPulse = 0;
  }

  init() {}

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, isBeat, beatIntensity } = audio;
    const wave = audio.getWaveformData();
    const freq = audio.getFrequencyData();

    this.scrollOffset += (1 + bandSmooth.bass * 5) * state.speed;
    if (isBeat) this.sunPulse = beatIntensity;
    else this.sunPulse *= 0.95;

    // Sun
    const sunY = h * 0.32;
    const sunR = 80 + this.sunPulse * 30 + energy * 20;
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

    // Horizon line
    const horizonY = h * 0.55;
    ctx.strokeStyle = getColor(state.palette, 0, 0.4);
    ctx.lineWidth = 1;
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
      const y = horizonY + (h - horizonY) * (t * t); // perspective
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
        const amplitude = 30 + energy * 60;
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
        const amplitude = 30 + energy * 60;
        const y = horizonY - Math.abs(wave[i]) * amplitude;
        ctx.lineTo(i * step, y);
      }
      ctx.stroke();
    }

    // Stars above horizon
    const starCount = 30;
    for (let i = 0; i < starCount; i++) {
      const sx = ((i * 7919 + 31) % w);
      const sy = ((i * 6271 + 17) % (horizonY - 20)) + 10;
      const flicker = Math.sin(state.time * 0.003 + i) * 0.3 + 0.5;
      const freqIdx = i % freq.length;
      const sz = 1 + (freq[freqIdx] || 0) * 3;
      ctx.beginPath();
      ctx.arc(sx, sy, sz, 0, Math.PI * 2);
      ctx.fillStyle = getColor(state.palette, i % 5, flicker);
      ctx.fill();
    }
  }
}


// ─────────────────────────────────────────────────
// 5. LIQUID MIRROR
//    Symmetric, mirrored blob shapes with refraction-like effects.
// ─────────────────────────────────────────────────
export class LiquidMirror {
  constructor() {
    this.phase = 0;
    this.layers = [];
  }

  init() {
    this.layers = [];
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
    const { bandSmooth, energy, isBeat, beatIntensity } = audio;
    const freq = audio.getFrequencyData();

    this.phase += 0.008 * state.speed;

    // Draw mirrored blobs
    this.layers.forEach((layer, li) => {
      const bandKeys = ['bass', 'lowMid', 'mid', 'highMid', 'high'];
      const bandVal = bandSmooth[bandKeys[li % bandKeys.length]] || 0;
      const points = layer.points;
      const angleStep = (Math.PI * 2) / points;

      // Generate blob vertices
      const vertices = [];
      for (let i = 0; i < points; i++) {
        const angle = i * angleStep + this.phase * layer.speed;
        const freqIdx = Math.floor((i / points) * freq.length * 0.5);
        const freqVal = freq[freqIdx] || 0;
        const r = layer.baseRadius * (0.6 + energy * 0.8) +
                  Math.sin(angle * 3 + this.phase + layer.phaseOffset) * 20 * (1 + bandVal) +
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

      const alpha = 0.1 + bandVal * 0.3;

      // Main blob
      drawBlob();
      ctx.strokeStyle = getColor(state.palette, li, alpha + 0.2);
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

    // Beat flash ring
    if (isBeat) {
      ctx.beginPath();
      ctx.arc(cx, cy, 20 + beatIntensity * 200, 0, Math.PI * 2);
      ctx.strokeStyle = getColor(state.palette, 0, 0.3 * beatIntensity);
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}


// ─────────────────────────────────────────────────
// 6. KALEIDOSCOPE
//    Real-time kaleidoscope of mirrored frequency segments with symmetry.
// ─────────────────────────────────────────────────
export class Kaleidoscope {
  constructor() {
    this.segments = 8;
    this.rotation = 0;
    this.trailCanvas = null;
    this.trailCtx = null;
  }

  init(ctx, canvas) {
    this.trailCanvas = document.createElement('canvas');
    this.trailCanvas.width = canvas.width;
    this.trailCanvas.height = canvas.height;
    this.trailCtx = this.trailCanvas.getContext('2d');
  }

  draw(ctx, canvas, audio, state) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const { bandSmooth, energy, isBeat, beatIntensity } = audio;
    const freq = audio.getFrequencyData();

    // Resize trail canvas if needed
    if (this.trailCanvas.width !== canvas.width || this.trailCanvas.height !== canvas.height) {
      this.trailCanvas.width = canvas.width;
      this.trailCanvas.height = canvas.height;
    }

    this.rotation += 0.003 * state.speed * (1 + bandSmooth.bass * 2);
    const segments = this.segments;
    const segAngle = (Math.PI * 2) / segments;

    // Draw one segment, then replicate with rotation + mirror
    for (let s = 0; s < segments; s++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(this.rotation + s * segAngle);
      if (s % 2 === 1) ctx.scale(1, -1); // mirror alternating segments

      // Draw frequency-driven shapes in this segment
      const maxR = Math.min(cx, cy) * 0.9;
      const barCount = Math.min(freq.length, 64);

      for (let i = 0; i < barCount; i++) {
        const t = i / barCount;
        const r = 20 + t * maxR;
        const val = freq[Math.floor(t * freq.length)] || 0;
        const angle = (t * segAngle * 0.8) - segAngle * 0.4;
        const len = val * 80 + 2;

        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;

        // Draw as small shapes instead of bars
        const size = 1 + val * 6;
        ctx.fillStyle = lerpPaletteColor(state.palette, t, 0.3 + val * 0.7);

        // Alternate between circles, diamonds, and lines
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

    // Center ornament
    const centerR = 15 + energy * 25;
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
  }
}


// ─────────────────────────────────────────────────
// 7. WAVEFORM TERRAIN
//    3D-ish terrain made of stacked waveforms scrolling toward camera.
// ─────────────────────────────────────────────────
export class WaveformTerrain {
  constructor() {
    this.rows = [];
    this.maxRows = 60;
  }

  init() {
    this.rows = [];
  }

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy } = audio;
    const wave = audio.getWaveformData();

    // Push new row
    if (wave.length > 0) {
      // Downsample waveform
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
      const perspective = r / this.maxRows; // 0 = front, 1 = back
      const spread = 0.3 + (1 - perspective) * 0.7;
      const xStart = w * (0.5 - spread / 2);
      const xEnd = w * (0.5 + spread / 2);
      const amplitude = (20 + energy * 80) * (1 - perspective * 0.7);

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
      const fillAlpha = 0.02 + depth * 0.06;
      ctx.fillStyle = PALETTES[state.palette]?.bg || '#0a0a1a';
      ctx.fill();

      const strokeAlpha = 0.05 + depth * 0.5;
      ctx.strokeStyle = lerpPaletteColor(state.palette, perspective, strokeAlpha);
      ctx.lineWidth = 0.5 + depth * 1.5;
      ctx.stroke();
    }

    // Front waveform highlight
    if (this.rows.length > 0) {
      const row = this.rows[0];
      const y = startY;
      const amplitude = 20 + energy * 80;

      ctx.beginPath();
      for (let i = 0; i < row.length; i++) {
        const t = i / (row.length - 1);
        const x = w * 0.15 + t * w * 0.7;
        const val = row[i] * amplitude;
        if (i === 0) ctx.moveTo(x, y - val);
        else ctx.lineTo(x, y - val);
      }
      ctx.strokeStyle = getColor(state.palette, 0, 0.8);
      ctx.lineWidth = 2;
      ctx.stroke();

      // Glow
      ctx.shadowColor = getColor(state.palette, 0, 0.5);
      ctx.shadowBlur = 10 * state.bloom;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }
}


// ─────────────────────────────────────────────────
// 8. ASCII DIMENSION
//    The entire scene rendered as a grid of ASCII characters
//    chosen by brightness/frequency. A retro terminal aesthetic.
// ─────────────────────────────────────────────────
export class ASCIIDimension {
  constructor() {
    this.chars = ' .:-=+*#%@'.split('');
    this.grid = [];
    this.phase = 0;
  }

  init() {
    this.grid = [];
  }

  draw(ctx, canvas, audio, state) {
    const w = canvas.width;
    const h = canvas.height;
    const { bandSmooth, energy, isBeat, beatIntensity } = audio;
    const freq = audio.getFrequencyData();
    const wave = audio.getWaveformData();

    this.phase += 0.01 * state.speed;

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

        // Normalized positions
        const nx = col / cols;
        const ny = row / rows;

        // Distance from center
        const dx = nx - 0.5;
        const dy = ny - 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);

        // Audio-driven value
        const freqIdx = Math.floor(nx * freq.length);
        const freqVal = freq[freqIdx] || 0;
        const waveIdx = Math.floor(nx * wave.length);
        const waveVal = wave.length > 0 ? Math.abs(wave[waveIdx]) : 0;

        // Combine patterns
        const ring = Math.sin(dist * 15 - this.phase * 3 + bandSmooth.bass * 5) * 0.5 + 0.5;
        const spiral = Math.sin(angle * 4 + dist * 10 - this.phase * 2) * 0.5 + 0.5;
        const column = freqVal;
        const rowWave = Math.abs(Math.sin(ny * Math.PI * 3 + this.phase + bandSmooth.mid * 3));

        // Mix patterns based on frequency bands
        let val = ring * bandSmooth.bass * 1.5 +
                  spiral * bandSmooth.mid * 1.2 +
                  column * 0.5 +
                  rowWave * bandSmooth.high * 0.8;

        val = Math.min(1, val * (0.5 + energy));

        // Beat flash
        if (isBeat && dist < 0.2 * beatIntensity) {
          val = 1;
        }

        // Pick character
        const charIdx = Math.min(this.chars.length - 1, Math.floor(val * this.chars.length));
        const char = this.chars[charIdx];

        if (char === ' ') continue;

        // Color based on position and audio
        ctx.fillStyle = lerpPaletteColor(state.palette, (nx + dist + this.phase * 0.1) % 1, 0.3 + val * 0.7);
        ctx.fillText(char, x, y);
      }
    }

    // Overlay: scanning line
    const scanY = ((state.time * 0.1 * state.speed) % h);
    ctx.fillStyle = getColor(state.palette, 0, 0.05);
    ctx.fillRect(0, scanY - 1, w, 2);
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
