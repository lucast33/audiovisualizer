/**
 * AudioEngine — handles Web Audio API, source connections, and frequency/waveform analysis.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.analyserLow = null;
    this.analyserMid = null;
    this.analyserHigh = null;
    this.source = null;
    this.gainNode = null;
    this.freqData = null;
    this.timeData = null;
    this.fftSize = 1024;
    this.smoothing = 0.8;
    this.sensitivity = 1.0;
    this.audioElement = null;
    this.stream = null;

    // Beat detection state
    this.energyHistory = [];
    this.beatThreshold = 1.4;
    this.lastBeatTime = 0;
    this.beatCooldown = 150; // ms
    this.isBeat = false;
    this.beatIntensity = 0;

    // Frequency band energies (normalized 0-1)
    this.bands = { sub: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, presence: 0, brilliance: 0 };
    this.bandSmooth = { sub: 0, bass: 0, lowMid: 0, mid: 0, highMid: 0, high: 0, presence: 0, brilliance: 0 };
    this.energy = 0;
    this.spectralCentroid = 0;
  }

  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this._setupAnalysers();
  }

  _setupAnalysers() {
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = this.fftSize * 2;
    this.analyser.smoothingTimeConstant = this.smoothing;

    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeData = new Uint8Array(this.analyser.fftSize);

    // Create band-split filters for more precise analysis
    this.splitter = this.ctx.createChannelSplitter(2);
    this.merger = this.ctx.createChannelMerger(2);
  }

  setFFTSize(size) {
    this.fftSize = size;
    if (this.analyser) {
      this.analyser.fftSize = size * 2;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.fftSize);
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
    this.source.connect(this.gainNode);
    this.gainNode.connect(this.analyser);
    // Only connect to destination for file playback
    if (this.audioElement) {
      this.gainNode.connect(this.ctx.destination);
    }
  }

  async connectMicrophone() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.stream = stream;
    if (!this.ctx) await this.init();
    const source = this.ctx.createMediaStreamSource(stream);
    this._connectSource(source);
  }

  async connectSystemAudio() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: true
    });
    // Stop the video track — we only need audio
    stream.getVideoTracks().forEach(t => t.stop());
    this.stream = stream;
    if (!this.ctx) await this.init();
    const source = this.ctx.createMediaStreamSource(stream);
    this._connectSource(source);

    // Handle stream ending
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

  /**
   * Call every frame to update analysis data.
   */
  update() {
    if (!this.analyser) return;

    this.analyser.getByteFrequencyData(this.freqData);
    this.analyser.getByteTimeDomainData(this.timeData);

    const n = this.freqData.length;
    const nyquist = this.ctx.sampleRate / 2;

    // Calculate frequency band energies
    const getBandEnergy = (lowHz, highHz) => {
      const lowBin = Math.floor(lowHz / nyquist * n);
      const highBin = Math.min(Math.ceil(highHz / nyquist * n), n - 1);
      let sum = 0;
      let count = 0;
      for (let i = lowBin; i <= highBin; i++) {
        sum += this.freqData[i];
        count++;
      }
      return count > 0 ? (sum / count / 255) * this.sensitivity : 0;
    };

    this.bands.sub       = getBandEnergy(20, 60);
    this.bands.bass      = getBandEnergy(60, 250);
    this.bands.lowMid    = getBandEnergy(250, 500);
    this.bands.mid       = getBandEnergy(500, 2000);
    this.bands.highMid   = getBandEnergy(2000, 4000);
    this.bands.high      = getBandEnergy(4000, 8000);
    this.bands.presence  = getBandEnergy(8000, 12000);
    this.bands.brilliance = getBandEnergy(12000, 20000);

    // Smooth bands
    const smoothFactor = 0.15;
    for (const key in this.bands) {
      this.bandSmooth[key] += (this.bands[key] - this.bandSmooth[key]) * smoothFactor;
    }

    // Overall energy
    let totalEnergy = 0;
    for (let i = 0; i < n; i++) totalEnergy += this.freqData[i];
    this.energy = (totalEnergy / n / 255) * this.sensitivity;

    // Spectral centroid (brightness indicator)
    let weightedSum = 0, unweightedSum = 0;
    for (let i = 0; i < n; i++) {
      weightedSum += i * this.freqData[i];
      unweightedSum += this.freqData[i];
    }
    this.spectralCentroid = unweightedSum > 0 ? weightedSum / unweightedSum / n : 0;

    // Beat detection
    this._detectBeat();
  }

  _detectBeat() {
    const now = performance.now();
    const bassEnergy = this.bands.sub * 0.4 + this.bands.bass * 0.6;

    this.energyHistory.push(bassEnergy);
    if (this.energyHistory.length > 60) this.energyHistory.shift();

    const avg = this.energyHistory.reduce((a, b) => a + b, 0) / this.energyHistory.length;

    if (bassEnergy > avg * this.beatThreshold &&
        now - this.lastBeatTime > this.beatCooldown &&
        bassEnergy > 0.15) {
      this.isBeat = true;
      this.beatIntensity = Math.min(bassEnergy / Math.max(avg, 0.01), 3);
      this.lastBeatTime = now;
    } else {
      this.isBeat = false;
      this.beatIntensity *= 0.92; // decay
    }
  }

  /**
   * Get normalized frequency data as Float32Array (0-1 range).
   */
  getFrequencyData() {
    if (!this.freqData) return new Float32Array(0);
    const out = new Float32Array(this.freqData.length);
    for (let i = 0; i < this.freqData.length; i++) {
      out[i] = (this.freqData[i] / 255) * this.sensitivity;
    }
    return out;
  }

  /**
   * Get waveform data as Float32Array (-1 to 1 range).
   */
  getWaveformData() {
    if (!this.timeData) return new Float32Array(0);
    const out = new Float32Array(this.timeData.length);
    for (let i = 0; i < this.timeData.length; i++) {
      out[i] = (this.timeData[i] - 128) / 128;
    }
    return out;
  }
}
