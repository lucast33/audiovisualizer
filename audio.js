/**
 * AudioEngine — handles Web Audio API, source connections, and deep frequency/rhythm analysis.
 * Tuned for high sensitivity and musical feature extraction.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.source = null;
    this.gainNode = null;
    this.freqData = null;
    this.timeData = null;
    this.floatFreqData = null;
    this.fftSize = 2048;
    this.smoothing = 0.4; // lower = more reactive
    this.sensitivity = 2.5; // much higher default
    this.audioElement = null;
    this.stream = null;

    // Beat detection — multi-band
    this.energyHistory = { sub: [], bass: [], mid: [], high: [] };
    this.historyLen = 45;
    this.beatThreshold = 1.25; // lower = more sensitive
    this.lastBeatTime = 0;
    this.beatCooldown = 100; // ms — faster response
    this.isBeat = false;
    this.beatIntensity = 0;
    this.beatDecay = 0.88;

    // Transient detection (for snares, hats, clicks)
    this.prevEnergy = 0;
    this.isTransient = false;
    this.transientIntensity = 0;

    // Frequency band energies (normalized 0-1, but can exceed with sensitivity)
    this.bands = { sub: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, presence: 0, brilliance: 0 };
    this.bandSmooth = { sub: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, presence: 0, brilliance: 0 };
    this.bandPeak = { sub: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, presence: 0, brilliance: 0 };
    this.energy = 0;
    this.energySmooth = 0;
    this.spectralCentroid = 0;
    this.spectralSpread = 0; // tonal width
    this.spectralFlux = 0;  // how fast the spectrum is changing
    this.prevSpectrum = null;

    // Tempo / rhythm estimation
    this.beatTimes = [];
    this.bpm = 0;
    this.bpmConfidence = 0;

    // Waveform RMS (true loudness)
    this.rms = 0;
    this.rmsSmooth = 0;
    this.peak = 0;

    // Dynamic range / "calm vs intense"
    this.intensity = 0; // 0 = silence, 1 = max energy. Smoothed over time.
    this.intensitySmooth = 0;

    // Dominant frequency bin
    this.dominantFreq = 0;
  }

  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._setupAnalysers();
  }

  _setupAnalysers() {
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.fftSize;
    this.analyser.smoothingTimeConstant = this.smoothing;
    this.analyser.minDecibels = -90;
    this.analyser.maxDecibels = -10;

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.floatFreqData = new Float32Array(this.analyser.frequencyBinCount);
    this.timeData = new Uint8Array(this.analyser.fftSize);
  }

  setFFTSize(size) {
    this.fftSize = size;
    if (this.analyser) {
      this.analyser.fftSize = size;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.floatFreqData = new Float32Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);
      this.prevSpectrum = null;
    }
  }

  setSmoothing(val) {
    this.smoothing = val;
    if (this.analyser) this.analyser.smoothingTimeConstant = val;
  }

  _connectSource(source) {
    if (this.source) {
      try { this.source.disconnect(); } catch (e) {}
    }
    this.source = source;
    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = 1.0;
    this.source.connect(this.gainNode);
    this.gainNode.connect(this.analyser);
    if (this.audioElement) {
      this.gainNode.connect(this.ctx.destination);
    }
  }

  async connectMicrophone() {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    this.stream = stream;
    if (!this.ctx) await this.init();
    const source = this.ctx.createMediaStreamSource(stream);
    this._connectSource(source);
  }

  async connectSystemAudio() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    });
    stream.getVideoTracks().forEach(t => t.stop());
    this.stream = stream;
    if (!this.ctx) await this.init();
    const source = this.ctx.createMediaStreamSource(stream);
    this._connectSource(source);
    stream.getAudioTracks()[0].onended = () => {
      this.disconnect();
      window.dispatchEvent(new Event('audio-disconnected'));
    };
  }

  async connectFile(file) {
    if (!this.ctx) await this.init();
    this.audioElement = new Audio();
    this.audioElement.crossOrigin = 'anonymous';
    this.audioElement.src = URL.createObjectURL(file);
    this.audioElement.loop = true;
    const source = this.ctx.createMediaElementSource(this.audioElement);
    this._connectSource(source);
    await this.audioElement.play();
  }

  disconnect() {
    if (this.source) {
      try { this.source.disconnect(); } catch (e) {}
    }
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    if (this.audioElement) {
      this.audioElement.pause();
      this.audioElement = null;
    }
  }

  update() {
    if (!this.analyser) return;

    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);
    this.analyser.getFloatFrequencyData(this.floatFreqData);

    const n = this.freqData.length;
    const nyquist = this.ctx.sampleRate / 2;
    const sens = this.sensitivity;

    // ── Frequency band energies (use peak-weighted average for punch) ──
    const getBandEnergy = (lowHz, highHz) => {
      const lowBin = Math.floor(lowHz / nyquist * n);
      const highBin = Math.min(Math.ceil(highHz / nyquist * n), n - 1);
      let sum = 0, peak = 0, count = 0;
      for (let i = lowBin; i <= highBin; i++) {
        const v = this.freqData[i] / 255;
        sum += v;
        if (v > peak) peak = v;
        count++;
      }
      const avg = count > 0 ? sum / count : 0;
      // Blend average and peak for punchier response
      return Math.min(2, (avg * 0.4 + peak * 0.6) * sens);
    };

    this.bands.sub       = getBandEnergy(20, 60);
    this.bands.bass      = getBandEnergy(60, 250);
    this.bands.lowMid    = getBandEnergy(250, 500);
    this.bands.mid       = getBandEnergy(500, 2000);
    this.bands.highMid   = getBandEnergy(2000, 4000);
    this.bands.high      = getBandEnergy(4000, 8000);
    this.bands.presence  = getBandEnergy(8000, 12000);
    this.bands.brilliance = getBandEnergy(12000, 20000);

    // Smooth bands — fast attack, slower release for natural feel
    for (const key in this.bands) {
      const raw = this.bands[key];
      const smooth = this.bandSmooth[key];
      if (raw > smooth) {
        this.bandSmooth[key] += (raw - smooth) * 0.5; // fast attack
      } else {
        this.bandSmooth[key] += (raw - smooth) * 0.12; // slow release
      }
      // Peak hold with decay
      if (raw > this.bandPeak[key]) this.bandPeak[key] = raw;
      else this.bandPeak[key] *= 0.97;
    }

    // ── Overall energy ──
    let totalEnergy = 0;
    for (let i = 0; i < n; i++) totalEnergy += this.freqData[i];
    this.energy = Math.min(2, (totalEnergy / n / 255) * sens);
    // Smooth energy
    if (this.energy > this.energySmooth) {
      this.energySmooth += (this.energy - this.energySmooth) * 0.4;
    } else {
      this.energySmooth += (this.energy - this.energySmooth) * 0.08;
    }

    // ── RMS from waveform (true loudness) ──
    let rmsSum = 0;
    let peakVal = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      rmsSum += v * v;
      const abs = Math.abs(v);
      if (abs > peakVal) peakVal = abs;
    }
    this.rms = Math.sqrt(rmsSum / this.timeData.length) * sens;
    this.peak = peakVal * sens;
    this.rmsSmooth += (this.rms - this.rmsSmooth) * 0.15;

    // ── Intensity (0-1, smoothed measure of how "loud/intense" the moment is) ──
    this.intensity = Math.min(1, this.energy * 0.5 + this.rms * 0.5);
    this.intensitySmooth += (this.intensity - this.intensitySmooth) * 0.06;

    // ── Spectral centroid (brightness) ──
    let weightedSum = 0, unweightedSum = 0;
    for (let i = 0; i < n; i++) {
      weightedSum += i * this.freqData[i];
      unweightedSum += this.freqData[i];
    }
    this.spectralCentroid = unweightedSum > 0 ? weightedSum / unweightedSum / n : 0;

    // ── Spectral spread ──
    if (unweightedSum > 0) {
      const mean = weightedSum / unweightedSum;
      let variance = 0;
      for (let i = 0; i < n; i++) {
        const diff = i - mean;
        variance += diff * diff * this.freqData[i];
      }
      this.spectralSpread = Math.sqrt(variance / unweightedSum) / n;
    }

    // ── Spectral flux (rate of spectral change) ──
    if (this.prevSpectrum) {
      let flux = 0;
      for (let i = 0; i < n; i++) {
        const diff = this.freqData[i] - this.prevSpectrum[i];
        if (diff > 0) flux += diff; // only positive changes (onsets)
      }
      this.spectralFlux = (flux / n / 255) * sens;
    }
    this.prevSpectrum = new Uint8Array(this.freqData);

    // ── Dominant frequency ──
    let maxBin = 0, maxVal = 0;
    for (let i = 1; i < n; i++) {
      if (this.freqData[i] > maxVal) {
        maxVal = this.freqData[i];
        maxBin = i;
      }
    }
    this.dominantFreq = maxBin * nyquist / n;

    // ── Beat detection (multi-band, more sensitive) ──
    this._detectBeat();

    // ── Transient detection ──
    this._detectTransient();
  }

  _detectBeat() {
    const now = performance.now();
    // Use sub + bass for beat detection
    const bassEnergy = this.bands.sub * 0.5 + this.bands.bass * 0.5;

    // Push to history
    this.energyHistory.bass.push(bassEnergy);
    if (this.energyHistory.bass.length > this.historyLen) this.energyHistory.bass.shift();

    const history = this.energyHistory.bass;
    const avg = history.reduce((a, b) => a + b, 0) / history.length;
    const variance = history.reduce((a, b) => a + (b - avg) * (b - avg), 0) / history.length;
    // Dynamic threshold: lower when variance is low (steady beat)
    const dynThreshold = this.beatThreshold - Math.min(0.3, variance * 2);

    if (bassEnergy > avg * dynThreshold &&
        now - this.lastBeatTime > this.beatCooldown &&
        bassEnergy > 0.08) { // much lower floor
      this.isBeat = true;
      this.beatIntensity = Math.min(3, bassEnergy / Math.max(avg, 0.01));
      this.lastBeatTime = now;

      // BPM tracking
      this.beatTimes.push(now);
      if (this.beatTimes.length > 30) this.beatTimes.shift();
      this._estimateBPM();
    } else {
      this.isBeat = false;
      this.beatIntensity *= this.beatDecay;
    }
  }

  _detectTransient() {
    // Transients = sudden increases in high frequency energy (snares, hats, clicks)
    const highEnergy = this.bands.highMid * 0.5 + this.bands.high * 0.3 + this.bands.presence * 0.2;
    const diff = highEnergy - this.prevEnergy;
    this.prevEnergy = highEnergy;

    if (diff > 0.15) {
      this.isTransient = true;
      this.transientIntensity = Math.min(2, diff * 5);
    } else {
      this.isTransient = false;
      this.transientIntensity *= 0.85;
    }
  }

  _estimateBPM() {
    if (this.beatTimes.length < 4) return;
    const intervals = [];
    for (let i = 1; i < this.beatTimes.length; i++) {
      intervals.push(this.beatTimes[i] - this.beatTimes[i - 1]);
    }
    // Filter out outliers (< 200ms or > 2000ms)
    const valid = intervals.filter(i => i > 200 && i < 2000);
    if (valid.length < 3) return;

    const avgInterval = valid.reduce((a, b) => a + b, 0) / valid.length;
    this.bpm = Math.round(60000 / avgInterval);
    // Confidence based on consistency
    const stddev = Math.sqrt(valid.reduce((a, b) => a + (b - avgInterval) ** 2, 0) / valid.length);
    this.bpmConfidence = Math.max(0, 1 - stddev / avgInterval);
  }

  getFrequencyData() {
    if (!this.freqData) return new Float32Array(0);
    const out = new Float32Array(this.freqData.length);
    for (let i = 0; i < this.freqData.length; i++) {
      out[i] = Math.min(2, (this.freqData[i] / 255) * this.sensitivity);
    }
    return out;
  }

  getWaveformData() {
    if (!this.timeData) return new Float32Array(0);
    const out = new Float32Array(this.timeData.length);
    for (let i = 0; i < this.timeData.length; i++) {
      out[i] = (this.timeData[i] - 128) / 128;
    }
    return out;
  }
}
