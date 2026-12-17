// Cinematic Sound Engine for EDIT LOBBY
// Uses local /audio/interstellar.mp3 (12:55, 775s) as the dominant musical core,
// layered with /audio/space-drone.mp3 ambient bed and /audio/scifi-whoosh.mp3
// directional transitions, synchronized to forward/backward scroll story.

const LOCAL_BGM_URL = '/audio/interstellar.mp3';
const REMOTE_BGM_URL = 'https://archive.org/download/InterstellarMainThemeExtraExtendedSoundtrackByHansZimmer/Interstellar%20Main%20Theme%20-%20Extra%20Extended%20-%20Soundtrack%20by%20Hans%20Zimmer.mp3';
const DRONE_URL = '/audio/space-drone.mp3';
const WHOOSH_URL = '/audio/scifi-whoosh.mp3';

// Mapped to the 12:55 (775s) Extra Extended Interstellar Main Theme
const CHAPTER_PROFILES = [
  { start: 6,   end: 68,  gain: 0.24, filterHz: 1050,  reverb: 0.48, drone: 0.06, sub: 0.00 }, // 0: Screening Room (Intro)
  { start: 72,  end: 148, gain: 0.34, filterHz: 1900,  reverb: 0.40, drone: 0.05, sub: 0.02 }, // 1: A Point of View
  { start: 150, end: 228, gain: 0.42, filterHz: 3000,  reverb: 0.36, drone: 0.04, sub: 0.03 }, // 2: The Exhibition
  { start: 230, end: 298, gain: 0.48, filterHz: 4400,  reverb: 0.32, drone: 0.03, sub: 0.04 }, // 3: Study 01
  { start: 300, end: 372, gain: 0.55, filterHz: 6500,  reverb: 0.26, drone: 0.02, sub: 0.05 }, // 4: The Edit Suite
  { start: 375, end: 448, gain: 0.64, filterHz: 9500,  reverb: 0.36, drone: 0.05, sub: 0.07 }, // 5: The Color Lab
  { start: 452, end: 582, gain: 0.90, filterHz: 18500, reverb: 0.50, drone: 0.09, sub: 0.16 }, // 6: The Sound Stage (GRAND CLIMAX)
  { start: 585, end: 658, gain: 0.56, filterHz: 5600,  reverb: 0.38, drone: 0.04, sub: 0.04 }, // 7: The Work
  { start: 660, end: 712, gain: 0.42, filterHz: 3200,  reverb: 0.44, drone: 0.03, sub: 0.02 }, // 8: The Editor
  { start: 715, end: 770, gain: 0.26, filterHz: 1400,  reverb: 0.62, drone: 0.05, sub: 0.00 }, // 9: Closing Frame (Resolution)
];

export class CinematicSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.bgmBus = null;
    this.sfxBus = null;
    this.bgmFilter = null;
    this.panner = null;
    this.reverbNode = null;
    this.reverbGain = null;
    this.compressor = null;
    this.analyser = null;
    this.freqData = null;
    this.noiseBuffer = null;

    this.stageDrone = null;
    this.ambientDrone = { buffer: null, source: null, gain: null, filter: null, started: false };
    this.whooshBuffer = null;

    this.decks = [];
    this.activeDeck = 0;
    this.crossfadeUntil = 0;
    this.bgmFailed = false;
    this.usedRemoteFallback = false;
    this.fallbackPad = null;

    this.isMuted = false;
    this.isInitialized = false;
    this.isPlaying = false;
    this.currentChapter = 0;
    this.scrollProgress = 0;
    this.scrollDirection = 1;
    this.soundEnergy = 0.42;
    this.pointerX = 0;

    this.lastSwellAt = 0;
    this.lastBreathAt = 0;
    this.lastTickAt = 0;
    this.lastGradeAt = 0;
    this.lastHoverAt = 0;
    this.toggleBtn = null;

    this._createToggleUI();
  }

  _createToggleUI() {
    if (typeof document === 'undefined') return;
    const btn = document.createElement('button');
    btn.id = 'soundToggle';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Toggle cinematic sound');
    btn.setAttribute('aria-pressed', 'false');
    btn.textContent = 'SOUND OFF';
    const isCompact = typeof window !== 'undefined' && window.innerWidth <= 600;
    btn.style.cssText = [
      'position:fixed',
      `right:${isCompact ? '16px' : '24px'}`,
      `top:${isCompact ? '74px' : '122px'}`,
      'z-index:90',
      'background:rgba(8,13,32,0.72)',
      'color:rgba(244,241,234,0.85)',
      'border:1px solid rgba(244,241,234,0.2)',
      `padding:${isCompact ? '6px 10px' : '7px 12px'}`,
      `font:500 ${isCompact ? '9px' : '10px'}/1 monospace`,
      'letter-spacing:0.14em',
      'cursor:pointer',
      'backdrop-filter:blur(8px)',
      'transition:opacity 0.25s,border-color 0.25s,color 0.25s',
    ].join(';');

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMute();
    });

    document.body.appendChild(btn);
    this.toggleBtn = btn;
  }

  _updateToggleUI() {
    if (!this.toggleBtn) return;
    const active = this.isPlaying && !this.isMuted;
    this.toggleBtn.textContent = active ? 'SOUND ON' : 'SOUND OFF';
    this.toggleBtn.setAttribute('aria-pressed', String(active));
    this.toggleBtn.style.borderColor = active
      ? 'rgba(244,241,234,0.45)'
      : 'rgba(244,241,234,0.2)';
  }

  init() {
    if (this.isInitialized) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;

    this.ctx = new AC();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.setValueAtTime(0, this.ctx.currentTime);

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
    this.compressor.ratio.setValueAtTime(3.5, this.ctx.currentTime);

    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.82;
    this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

    this.bgmFilter = this.ctx.createBiquadFilter();
    this.bgmFilter.type = 'lowpass';
    this.bgmFilter.frequency.setValueAtTime(1200, this.ctx.currentTime);
    this.bgmFilter.Q.setValueAtTime(0.7, this.ctx.currentTime);

    this.panner = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (this.panner) this.panner.pan.setValueAtTime(0, this.ctx.currentTime);

    this.bgmBus = this.ctx.createGain();
    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.setValueAtTime(0.78, this.ctx.currentTime);

    this.reverbNode = this._createReverb(2.6, 2.2);
    this.reverbGain = this.ctx.createGain();
    this.reverbGain.gain.setValueAtTime(0.35, this.ctx.currentTime);

    this.noiseBuffer = this._createNoiseBuffer(2.0);

    // Routing: bgmBus -> bgmFilter -> (panner) -> analyser + reverb -> compressor -> masterGain -> destination
    this.bgmBus.connect(this.bgmFilter);
    if (this.panner) {
      this.bgmFilter.connect(this.panner);
      this.panner.connect(this.analyser);
      this.panner.connect(this.reverbNode);
    } else {
      this.bgmFilter.connect(this.analyser);
      this.bgmFilter.connect(this.reverbNode);
    }
    this.reverbNode.connect(this.reverbGain);
    this.reverbGain.connect(this.analyser);

    this.sfxBus.connect(this.analyser);
    this.sfxBus.connect(this.reverbNode);
    this.analyser.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this._initStageDrone();
    this._initDecks();
    this._loadExtraAssets();
    this.isInitialized = true;
  }

  _loadExtraAssets() {
    if (!this.ctx || typeof fetch !== 'function') return;

    // Load studio space drone bed
    fetch(DRONE_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject()))
      .then((buf) => this.ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.ambientDrone.buffer = decoded;
        if (this.isPlaying && !this.ambientDrone.started) {
          this._startAmbientDrone();
        }
      })
      .catch(() => {});

    // Load studio transition whoosh
    fetch(WHOOSH_URL)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject()))
      .then((buf) => this.ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.whooshBuffer = decoded;
      })
      .catch(() => {});
  }

  _startAmbientDrone() {
    if (!this.ctx || !this.ambientDrone.buffer || this.ambientDrone.started) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.ambientDrone.buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(340, this.ctx.currentTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, this.ctx.currentTime);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.bgmBus);
    src.start();

    this.ambientDrone.source = src;
    this.ambientDrone.filter = filter;
    this.ambientDrone.gain = gain;
    this.ambientDrone.started = true;
  }

  _createReverb(duration = 2.4, decay = 2.0) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    const convolver = this.ctx.createConvolver();
    convolver.buffer = impulse;
    return convolver;
  }

  _createNoiseBuffer(duration = 2.0) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const buffer = this.ctx.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 2.5;
    }
    return buffer;
  }

  _initStageDrone() {
    const droneGain = this.ctx.createGain();
    droneGain.gain.setValueAtTime(0, this.ctx.currentTime);
    droneGain.connect(this.bgmBus);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(73.42, this.ctx.currentTime); // D2
    osc1.connect(droneGain);
    osc1.start();

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(110.0, this.ctx.currentTime); // A2
    const fifthGain = this.ctx.createGain();
    fifthGain.gain.setValueAtTime(0.35, this.ctx.currentTime);
    osc2.connect(fifthGain);
    fifthGain.connect(droneGain);
    osc2.start();

    this.stageDrone = { droneGain, osc1, osc2 };
  }

  _initDecks() {
    for (let i = 0; i < 2; i++) {
      const audio = new Audio();
      audio.crossOrigin = 'anonymous';
      audio.preload = 'auto';
      audio.loop = false;
      audio.src = LOCAL_BGM_URL;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(i === 0 ? 1 : 0, this.ctx.currentTime);

      const deck = { audio, gain, source: null, pendingSeek: null };

      try {
        deck.source = this.ctx.createMediaElementSource(audio);
        deck.source.connect(gain);
        gain.connect(this.bgmBus);
      } catch {
        this.bgmFailed = true;
      }

      const applyPendingSeek = () => {
        if (deck.pendingSeek !== null) {
          audio.currentTime = deck.pendingSeek;
          deck.pendingSeek = null;
        } else if (i === this.activeDeck && this.isPlaying && !this.bgmFailed) {
          const profile = CHAPTER_PROFILES[this.currentChapter] || CHAPTER_PROFILES[0];
          if (audio.currentTime < profile.start - 1) {
            audio.currentTime = profile.start;
          }
        }
      };

      audio.addEventListener('loadedmetadata', applyPendingSeek);
      audio.addEventListener('canplay', () => {
        if (deck.pendingSeek !== null) {
          audio.currentTime = deck.pendingSeek;
          deck.pendingSeek = null;
        }
      });

      audio.addEventListener('timeupdate', () => {
        if (i !== this.activeDeck || !this.isPlaying || this.bgmFailed) return;
        if (performance.now() < this.crossfadeUntil) return;
        const profile = CHAPTER_PROFILES[this.currentChapter] || CHAPTER_PROFILES[0];
        if (audio.currentTime >= profile.end - 2.4) {
          if (this.currentChapter === CHAPTER_PROFILES.length - 1) {
            if (this.masterGain) {
              this.masterGain.gain.setTargetAtTime(0.02, this.ctx.currentTime, 1.4);
            }
          } else {
            this._crossfadeToPassage(profile.start);
          }
        }
      });

      audio.addEventListener('ended', () => {
        if (i !== this.activeDeck || !this.isPlaying || this.bgmFailed) return;
        if (this.currentChapter === CHAPTER_PROFILES.length - 1) {
          if (this.masterGain) {
            this.masterGain.gain.setTargetAtTime(0.02, this.ctx.currentTime, 1.4);
          }
        } else {
          const profile = CHAPTER_PROFILES[this.currentChapter] || CHAPTER_PROFILES[0];
          this._crossfadeToPassage(profile.start);
        }
      });

      audio.addEventListener('error', () => {
        if (!this.usedRemoteFallback && audio.src.includes(LOCAL_BGM_URL)) {
          this.usedRemoteFallback = true;
          audio.src = REMOTE_BGM_URL;
          return;
        }
        this.bgmFailed = true;
        if (this.isPlaying && !this.fallbackPad) {
          this._startFallbackPad();
        }
      });

      this.decks.push(deck);
    }
  }

  _startFallbackPad() {
    if (!this.ctx || this.fallbackPad) return;
    const freqs = [73.42, 110.0, 146.83, 220.0, 261.63];
    const padGain = this.ctx.createGain();
    padGain.gain.setValueAtTime(0.001, this.ctx.currentTime);
    padGain.gain.exponentialRampToValueAtTime(0.18, this.ctx.currentTime + 2.5);
    padGain.connect(this.bgmBus);

    const oscs = freqs.map((f, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, this.ctx.currentTime);
      osc.connect(padGain);
      osc.start();
      return osc;
    });

    this.fallbackPad = { oscs, padGain };
  }

  unlockAndPlay() {
    if (!this.isInitialized) this.init();
    if (!this.ctx) return;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.isPlaying) {
      this.isPlaying = true;
      if (this.ambientDrone.buffer && !this.ambientDrone.started) {
        this._startAmbientDrone();
      }
      if (this.bgmFailed) {
        this._startFallbackPad();
      } else {
        const deck = this.decks[this.activeDeck];
        if (deck && deck.audio.paused) {
          const profile = CHAPTER_PROFILES[this.currentChapter] || CHAPTER_PROFILES[0];
          if (deck.audio.readyState >= 1) {
            if (deck.audio.currentTime < profile.start - 1 || deck.audio.currentTime > profile.end) {
              deck.audio.currentTime = profile.start;
            }
          } else {
            deck.pendingSeek = profile.start;
          }
          deck.audio.play().catch(() => {});
        }
      }
    }

    this.updateDynamics();
    this._updateToggleUI();
  }

  toggleMute() {
    if (!this.isInitialized) {
      this.isMuted = false;
      this.unlockAndPlay();
      return;
    }
    this.isMuted = !this.isMuted;
    if (!this.isMuted && !this.isPlaying) {
      this.unlockAndPlay();
    } else {
      this.updateDynamics();
      this._updateToggleUI();
    }
  }

  setChapter(index) {
    if (index < 0 || index >= CHAPTER_PROFILES.length) return;
    if (this.currentChapter === index) return;

    const prev = this.currentChapter;
    const direction = index > prev ? 'forward' : 'backward';
    this.scrollDirection = direction === 'forward' ? 1 : -1;
    this.currentChapter = index;

    if (this.isPlaying && !this.isMuted) {
      if (!this.bgmFailed) {
        const profile = CHAPTER_PROFILES[index];
        const current = this.decks[this.activeDeck];
        const curTime = current ? (current.audio.currentTime || 0) : 0;
        if (curTime < profile.start - 4 || curTime > profile.end) {
          this._crossfadeToPassage(profile.start);
        }
      }
      const swellIntensity = index === 6 ? 1.0 : 0.65;
      this.playTransitionSwell(direction, swellIntensity);
    }

    this.updateDynamics();
  }

  _crossfadeToPassage(targetSec) {
    if (!this.ctx || this.decks.length < 2) return;
    const nowMs = performance.now();
    if (nowMs < this.crossfadeUntil) return;

    const fadeSec = 2.0;
    this.crossfadeUntil = nowMs + fadeSec * 1000 + 400;

    const current = this.decks[this.activeDeck];
    const nextIdx = 1 - this.activeDeck;
    const next = this.decks[nextIdx];

    if (next.audio.readyState >= 1) {
      next.audio.currentTime = targetSec;
      next.pendingSeek = null;
    } else {
      next.pendingSeek = targetSec;
    }

    next.audio.play().catch(() => {});

    const now = this.ctx.currentTime;
    current.gain.gain.cancelScheduledValues(now);
    current.gain.gain.setValueAtTime(current.gain.gain.value, now);
    current.gain.gain.linearRampToValueAtTime(0, now + fadeSec);

    next.gain.gain.cancelScheduledValues(now);
    next.gain.gain.setValueAtTime(0, now);
    next.gain.gain.linearRampToValueAtTime(1, now + fadeSec);

    this.activeDeck = nextIdx;
  }

  setScrollProgress(progress) {
    const clamped = Math.max(0, Math.min(1, progress));
    const delta = clamped - this.scrollProgress;
    if (Math.abs(delta) > 0.0001) {
      this.scrollDirection = delta > 0 ? 1 : -1;
      const velocity = Math.min(1, Math.abs(delta) * 45);
      if (velocity > 0.14) {
        this.playScrollBreath(velocity, this.scrollDirection);
      }
    }
    this.scrollProgress = clamped;
    this.updateDynamics();
  }

  setSoundEnergy(energy) {
    this.soundEnergy = Math.max(0, Math.min(1, energy));
    this.updateDynamics();
  }

  setPointerX(px) {
    this.pointerX = Math.max(-1, Math.min(1, px));
    if (this.panner && this.ctx) {
      this.panner.pan.setTargetAtTime(this.pointerX * 0.14, this.ctx.currentTime, 0.2);
    }
  }

  updateDynamics() {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (this.isMuted || !this.isPlaying) {
      this.masterGain.gain.setTargetAtTime(0, now, 0.15);
      return;
    }

    const scaled = this.scrollProgress * (CHAPTER_PROFILES.length - 1);
    const idx = Math.min(Math.floor(scaled), CHAPTER_PROFILES.length - 2);
    const blend = scaled - idx;

    const pA = CHAPTER_PROFILES[idx];
    const pB = CHAPTER_PROFILES[idx + 1];

    const baseGain = pA.gain + (pB.gain - pA.gain) * blend;
    const baseFilter = pA.filterHz + (pB.filterHz - pA.filterHz) * blend;
    const baseReverb = pA.reverb + (pB.reverb - pA.reverb) * blend;
    const baseDrone = pA.drone + (pB.drone - pA.drone) * blend;
    const baseSub = pA.sub + (pB.sub - pA.sub) * blend;

    const energyBoost = this.soundEnergy * 0.24;
    const targetGain = Math.min(0.92, Math.max(0.06, baseGain + energyBoost));
    const targetFilter = Math.min(20000, baseFilter * (0.75 + this.soundEnergy * 0.65));
    const targetReverb = Math.min(0.75, baseReverb + this.soundEnergy * 0.18);
    const targetSub = baseSub * (0.5 + this.soundEnergy * 0.9);
    const targetAmbient = baseDrone * (0.65 + this.soundEnergy * 0.6);

    this.masterGain.gain.setTargetAtTime(targetGain, now, 0.35);
    this.bgmFilter.frequency.setTargetAtTime(targetFilter, now, 0.4);
    this.reverbGain.gain.setTargetAtTime(targetReverb, now, 0.45);
    if (this.stageDrone) {
      this.stageDrone.droneGain.gain.setTargetAtTime(targetSub, now, 0.45);
    }
    if (this.ambientDrone.gain) {
      this.ambientDrone.gain.gain.setTargetAtTime(targetAmbient, now, 0.5);
    }
  }

  playTransitionSwell(direction = 'forward', intensity = 0.65) {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastSwellAt < 900) return;
    this.lastSwellAt = now;

    const t = this.ctx.currentTime;
    const isForward = direction === 'forward';

    // 1. Sub-harmonic tone (rising on forward, descending on backward)
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(isForward ? 65.4 : 110.0, t);
    osc.frequency.exponentialRampToValueAtTime(isForward ? 110.0 : 65.4, t + 1.3);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isForward ? 180 : 650, t);
    filter.frequency.exponentialRampToValueAtTime(isForward ? 750 : 180, t + 1.2);

    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.08 * intensity, t + (isForward ? 0.55 : 0.25));
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 1.65);
    osc.onended = () => { osc.disconnect(); filter.disconnect(); g.disconnect(); };

    // 2. Studio sci-fi whoosh (or synthesized air fallback)
    if (this.whooshBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.whooshBuffer;
      src.playbackRate.setValueAtTime(isForward ? 1.05 : 0.78, t);

      const wFilter = this.ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.Q.setValueAtTime(1.1, t);
      wFilter.frequency.setValueAtTime(isForward ? 280 : 1300, t);
      wFilter.frequency.exponentialRampToValueAtTime(isForward ? 1400 : 240, t + 1.1);

      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.001, t);
      wGain.gain.linearRampToValueAtTime(0.07 * intensity, t + 0.35);
      wGain.gain.exponentialRampToValueAtTime(0.001, t + 1.35);

      src.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(this.sfxBus);
      src.start(t, 0.15, 1.35);
      src.onended = () => { src.disconnect(); wFilter.disconnect(); wGain.disconnect(); };
    } else if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.Q.setValueAtTime(1.4, t);
      nFilter.frequency.setValueAtTime(isForward ? 260 : 1400, t);
      nFilter.frequency.exponentialRampToValueAtTime(isForward ? 1500 : 240, t + 1.1);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, t);
      nGain.gain.linearRampToValueAtTime(0.045 * intensity, t + 0.45);
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 1.25);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.sfxBus);
      noise.start(t);
      noise.stop(t + 1.3);
      noise.onended = () => { noise.disconnect(); nFilter.disconnect(); nGain.disconnect(); };
    }
  }

  playScrollBreath(velocity = 0.3, direction = 1) {
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer || this.isMuted || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastBreathAt < 240) return;
    this.lastBreathAt = now;

    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.0, t);
    const startHz = direction > 0 ? 320 : 720;
    const endHz = direction > 0 ? 780 : 280;
    filter.frequency.setValueAtTime(startHz, t);
    filter.frequency.exponentialRampToValueAtTime(endHz, t + 0.25);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.018 * velocity, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.sfxBus);
    noise.start(t);
    noise.stop(t + 0.3);
    noise.onended = () => { noise.disconnect(); filter.disconnect(); g.disconnect(); };
  }

  playEditTick() {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastTickAt < 45) return;
    this.lastTickAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, t);
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.05);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  playTransportClick(isStarting = true) {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isStarting ? 440 : 330, t);
    osc.frequency.exponentialRampToValueAtTime(isStarting ? 660 : 220, t + 0.06);
    g.gain.setValueAtTime(0.04, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.085);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  playColorShimmer(valueNorm = 0.5) {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastGradeAt < 55) return;
    this.lastGradeAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(640 + valueNorm * 360, t);
    g.gain.setValueAtTime(0.02, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);

    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.075);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  playUiHover() {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const now = performance.now();
    if (now - this.lastHoverAt < 120) return;
    this.lastHoverAt = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t);
    osc.frequency.exponentialRampToValueAtTime(293.66, t + 0.09);
    g.gain.setValueAtTime(0.015, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.12);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  playUiClick() {
    if (!this.ctx || !this.sfxBus || this.isMuted || !this.isPlaying) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(392, t);
    osc.frequency.exponentialRampToValueAtTime(196, t + 0.05);
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(this.sfxBus);
    osc.start(t);
    osc.stop(t + 0.065);
    osc.onended = () => { osc.disconnect(); g.disconnect(); };
  }

  getFrequencyData() {
    if (!this.analyser || !this.freqData || this.isMuted || !this.isPlaying) return null;
    this.analyser.getByteFrequencyData(this.freqData);
    return this.freqData;
  }
}
