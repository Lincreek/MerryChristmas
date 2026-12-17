import { FILM, TREE, cometAngle, cometHeight, cascadeTime, fireworks } from '../config.js?v=31';

import { MathUtils } from 'three';
const { smoothstep }=MathUtils;

export class HolidaySoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambienceGain = null;
    this.sfxGain = null;
    this.bgmGain = null;
    this.reverbNode = null;

    this.nextBeat = null;

    this.isStarted = false;
    this.isMuted = false;
    this.lastSparkleAt = 0;
    this.lastTime = 0;

    this._chimeScale = [
      392.0, 440.0, 493.88, 587.33, 659.25, 739.99,
      783.99, 880.0, 987.77, 1174.66, 1318.51, 1479.98,
      1567.98, 1760.0, 1975.53, 2349.32, 2637.02, 2959.96,
      3135.96, 3520.0,
    ];
    this.score = this._buildScore();
  }

  async unlockAndStart(startMuted = false) {
    this.isMuted = startMuted;

    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = startMuted ? 0.0 : 0.92;
      this.masterGain.connect(this.ctx.destination);

      this.mix = this.ctx.createGain();
      this.mix.connect(this.masterGain);
      // 精简为 2.2s 立体声雪谷混响，兼顾空灵大厅感与极速起播零卡顿
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = this._createSnowValleyImpulse(2.2, 2.4);

      const reverbWet = this.ctx.createGain();
      reverbWet.gain.value = 0.45;
      this.reverbNode.connect(reverbWet);
      reverbWet.connect(this.mix);

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = 0.001;
      this.ambienceGain.connect(this.mix);
      this.ambienceGain.connect(this.reverbNode);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.78;
      this.sfxGain.connect(this.mix);
      this.sfxGain.connect(this.reverbNode);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0.001;
      this.bgmGain.connect(this.mix);
      this.bgmGain.connect(this.reverbNode);

      this._startPolarWindAndHoverDrone();
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.isStarted = true;
    this.playOpeningAudioScore();
  }

  playOpeningAudioScore() {
    if (!this.ctx) return;
    this.lastTime = 0;

    const now = this.ctx.currentTime;
    this.ambienceGain.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.setValueAtTime(Math.max(0.001, this.ambienceGain.gain.value), now);
    this.ambienceGain.gain.linearRampToValueAtTime(0.82, now + 1.2);

    this.warm=false;
    this._startOrRestartBgm(now);
  }

  _buildScore() {
    const events=[];
    const add=(at,play)=>events.push({at,play});
    const bell=(at,hz,gain,pan=0,duration=1.2,attack=.008)=>
      add(at,offset=>this._playCelestaTone(hz,gain,duration,pan,true,offset,attack));
    const {starBurst,release,holdView,plazaRing,auroraBloom}=FILM.cues;
    for(let i=0;i<24;i++){
      const u=i/24;
      bell(3.8+6.2*u,this._chimeScale[Math.floor(i*19/23)],.11+u*.13,Math.sin(cometAngle(cometHeight(u)))*.46);
    }
    add(6.28,d=>this._sweep(d,.64,2600,260,.38,true));
    add(starBurst,d=>this._bass(d,104,44,.42,.32));
    [587,740,988,1175,1568,2349].forEach((hz,i)=>bell(starBurst+i*.022,hz,.14,(i-2.5)*.24,3));
    add(holdView,d=>this._sweep(d,release-holdView,200,4000,.32,false));
    add(release,d=>this._bass(d,55,35,.6,.46));
    [196,293.66,392,493.88,587.33,739.99].forEach((hz,i)=>bell(release,hz,.12,(i-2.5)*.2,2.7));

    // 从真实灯串的高度反解触发时间，稀疏采样限制密集音符。
    let last=-1;
    for(let i=479;i>=0;i--){
      const h=(i/479)**.82;
      const at=cascadeTime(TREE.baseY+.42+h*(TREE.height-.62));
      if(at-last<1/12)continue;
      bell(at,this._chimeScale[Math.round(h*19)],.075,.45*Math.sin(i*30*Math.PI/479),.86);
      last=at;
    }
    add(plazaRing[0],d=>this._bass(d,85,42,.64,.24));
    for(let i=0;i<15;i++)bell(plazaRing[0]+i*.21,this._chimeScale[3+i],.067,0,1.4);
    const lamps=[];
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8+.18;
      const r=24.2+Math.sin(i*2.7)*1.6+20*smoothstep(-Math.cos(a),.36,.82);
      lamps.push([21-3.6*Math.max(0,(44.5-r)/42)**(1/2.2),a]);
    }
    for(const [at,a] of lamps.sort((a,b)=>a[0]-b[0])){
      if(at-last<.125)continue;
      bell(at,1760,.052,.6*Math.cos(a),.92);last=at;
    }
    [196,293.66,369.99,493.88,880].forEach((hz,i)=>bell(auroraBloom,hz,.085,(i-2)*.25,4,.86));
    for(const [t,,,dist] of fireworks){
      add(t+.10+(dist-12)*.018,d=>{
        this._bass(d,115,39,.46,.19);
        this._sweep(d,.62,1600,140,.22,true);
      });
    }
    return events.sort((a,b)=>a.at-b.at);
  }

  syncFilmTime(t,playing) {
    if(!this.ctx || !this.isStarted)return;
    const now=this.ctx.currentTime;
    this._scheduleMusic(now);
    const previous=this.lastTime;
    this.lastTime=t;
    const duck=t>=FILM.cues.inhale[0] && t<FILM.cues.starBurst;
    if(this.ducked!==duck){
      this.ducked=duck;
      this.mix.gain.setValueAtTime(duck?10**(-12/20):1,now);
    }
    const warm=t>=FILM.cues.release;
    if(this.warm!==warm){
      this.warm=warm;
      this.ambienceGain.gain.setTargetAtTime(warm?.22:.82,now,.8);
      this.bgmGain.gain.setTargetAtTime(warm?0.68:.22,now,.8);
    }
    if(!playing || this.isMuted || t<=previous || t-previous>.13)return;
    for(const event of this.score){
      if(event.at>t+.035)break;
      if(event.at>previous+.035)event.play(Math.max(0,event.at-t));
    }
  }

  _bass(delay,from,to,length,gain) {
    const ctx=this.ctx, t=ctx.currentTime+delay;
    const osc=ctx.createOscillator(),env=ctx.createGain();
    osc.frequency.setValueAtTime(from,t);
    osc.frequency.exponentialRampToValueAtTime(to,t+length);
    env.gain.setValueAtTime(0,t);
    env.gain.linearRampToValueAtTime(gain,t+.012);
    env.gain.exponentialRampToValueAtTime(.0001,t+length);
    osc.connect(env).connect(this.sfxGain);
    osc.start(t);osc.stop(t+length);
  }

  _sweep(delay,length,from,to,peak,decay) {
    const ctx=this.ctx,t=ctx.currentTime+delay;
    const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),env=ctx.createGain();
    noise.buffer=this.whiteNoise;
    filter.type='bandpass';
    filter.frequency.setValueAtTime(from,t);
    filter.frequency.exponentialRampToValueAtTime(to,t+length);
    env.gain.setValueAtTime(.0001,t);
    env.gain.linearRampToValueAtTime(peak,t+length*(decay?.1:.96));
    env.gain.linearRampToValueAtTime(0,t+length);
    noise.connect(filter).connect(env).connect(this.sfxGain);
    noise.start(t);noise.stop(t+length);
  }

  toggleMute() {
    this.isMuted = !this.isMuted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0.0 : 0.92, now, 0.08);
    }
    return this.isMuted;
  }

  playBalloonChime(seedIndex = 0, isClick = true) {
    if (!this.ctx || !this.isStarted || this.isMuted) return;
    const nowMs = performance.now();
    if (!isClick && nowMs - this.lastSparkleAt < 220) return;
    this.lastSparkleAt = nowMs;

    const bellNotes = [783.99, 880.0, 987.77, 1174.66, 1318.51, 1567.98, 1760.0, 1975.53];
    const freq = bellNotes[Math.abs(seedIndex) % bellNotes.length];
    const amp = isClick ? 0.22 : 0.085;
    this._playCelestaTone(freq, amp, isClick ? 1.8 : 0.9, (Math.random() - 0.5) * 0.5, true);
    if (isClick) {
      this._playCelestaTone(freq * 2.0, 0.09, 1.2, 0, true,.055);
    }
  }

  playFinaleShimmer() {
    if (!this.ctx || !this.isStarted || this.isMuted) return;
    [1046.5, 1318.51, 1567.98, 1975.53, 2349.32].forEach((f, idx) => {
      this._playCelestaTone(f, 0.08, 2.2, (idx - 2) * 0.28, true,idx*.11);
    });
  }

  _startOrRestartBgm(now) {
    this.bgmGain.gain.cancelScheduledValues(now);
    this.bgmGain.gain.setValueAtTime(0.08, now);
    this.bgmGain.gain.linearRampToValueAtTime(0.22, now + 8.0);

    this.nextBeat=now;
    this.beat=0;
    this.bars = [
      { bass: 196.0, notes: [587.33, 783.99, 987.77, 1174.66] },
      { bass: 196.0, notes: [739.99, 987.77, 1174.66, 1479.98] },
      { bass: 261.63, notes: [659.25, 880.0, 1046.5, 1318.51] },
      { bass: 261.63, notes: [622.25, 880.0, 1046.5, 1244.51] },
      { bass: 293.66, notes: [587.33, 783.99, 987.77, 1567.98] },
      { bass: 329.63, notes: [659.25, 783.99, 1174.66, 1318.51] },
      { bass: 220.0, notes: [659.25, 880.0, 1108.73, 1318.51] },
      { bass: 293.66, notes: [659.25, 880.0, 987.77, 1174.66] },
    ];

  }

  _scheduleMusic(now) {
    if(this.nextBeat===null)return;
    if(this.nextBeat<now-.56)this.nextBeat=now;
    while(this.nextBeat<=now+.12){
      const bar=this.bars[Math.floor(this.beat/4)%this.bars.length];
      const beat=this.beat%4,delay=Math.max(0,this.nextBeat-now);
      if(!beat)this._playCelestaTone(bar.bass,.16,2.6,-.15,false,delay);
      this._playCelestaTone(bar.notes[beat],.14,1.8,(beat-1.5)*.22,false,delay);
      this.beat++;
      this.nextBeat+=.56;
    }
  }

  _playCelestaTone(freq, peakGain, duration, panValue = 0, toSfxBus = true, delay=0, attack=.008) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;

    const oscMain = this.ctx.createOscillator();
    const oscBell = this.ctx.createOscillator();
    oscMain.type = 'sine';
    oscBell.type = 'sine';
    oscMain.frequency.setValueAtTime(freq, t0);
    oscBell.frequency.setValueAtTime(freq * 2.756, t0);

    const bellGain = this.ctx.createGain();
    bellGain.gain.setValueAtTime(peakGain * 0.24, t0);
    bellGain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration * 0.35);

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    oscMain.connect(env);
    oscBell.connect(bellGain);
    bellGain.connect(env);

    const targetBus = toSfxBus ? this.sfxGain : this.bgmGain;
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.max(-1, Math.min(1, panValue)), t0);
      env.connect(panner);
      panner.connect(targetBus);
    } else {
      env.connect(targetBus);
    }

    oscMain.start(t0);
    oscBell.start(t0);
    oscMain.stop(t0 + duration + 0.05);
    oscBell.stop(t0 + duration + 0.05);
  }

  _startPolarWindAndHoverDrone() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 3;
    const noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    this.whiteNoise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
    const whiteData=this.whiteNoise.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      if(i<whiteData.length)whiteData[i]=white;
      data[i] = (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
    }

    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 420;
    windFilter.Q.value = 4.8;

    const windLfo = ctx.createOscillator();
    const windLfoGain = ctx.createGain();
    windLfo.frequency.value = 0.14;
    windLfoGain.gain.value = 185;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);

    const windLevel = ctx.createGain();
    windLevel.gain.value = 0.26;

    windSrc.connect(windFilter);
    windFilter.connect(windLevel);
    windLevel.connect(this.ambienceGain);

    windSrc.start();
    windLfo.start();

    [98.0, 146.83].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.038 : 0.022;
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start();
    });
  }

  _createSnowValleyImpulse(seconds, decay) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const channel = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        channel[i] = (Math.random() * 2 - 1) * env * 0.45;
      }
    }
    return impulse;
  }
}
