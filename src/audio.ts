// Audio: open-licensed recordings only (see public/audio/CREDITS.md).
export type Sfx = 'click' | 'hover' | 'place' | 'placeStop' | 'erase' | 'invalid' | 'start' | 'win' | 'lose' | 'star' | 'unlock' | 'undo' | 'toggle' | 'arrive' | 'whoosh' | 'open' | 'close';

const FILES: Record<Sfx, string[]> = {
  click: ['click.ogg'],
  hover: ['hover.ogg'],
  place: ['place1.ogg', 'place2.ogg', 'place3.ogg'],
  placeStop: ['stop.ogg'],
  erase: ['erase.ogg'],
  invalid: ['invalid.ogg'],
  start: ['start.ogg'],
  win: ['win.ogg'],
  lose: ['lose.ogg'],
  star: ['star.ogg'],
  unlock: ['unlock.ogg'],
  undo: ['undo.ogg'],
  toggle: ['toggle.ogg'],
  arrive: ['arrive.ogg'],
  whoosh: ['whoosh.ogg'],
  open: ['open.ogg'],
  close: ['close.ogg'],
};
const VOL: Partial<Record<Sfx, number>> = { hover: 0.25, arrive: 0.25, place: 0.7, click: 0.6, erase: 0.6, star: 0.9 };

class AudioSys {
  ctx: AudioContext | null = null;
  buffers = new Map<string, AudioBuffer>();
  sfxGain!: GainNode;
  musicGain!: GainNode;
  ambGain!: GainNode;
  music: HTMLAudioElement | null = null;
  musicSrc: MediaElementAudioSourceNode | null = null;
  amb: { el: HTMLAudioElement; node: MediaElementAudioSourceNode; gain: GainNode }[] = [];
  settings = { music: 0.6, sfx: 0.8 };
  private last = new Map<string, number>();
  private track = 0;
  tracks = ['music/track1.ogg', 'music/track2.ogg', 'music/track3.ogg'];

  init() {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.sfxGain = this.ctx.createGain();
    this.musicGain = this.ctx.createGain();
    this.ambGain = this.ctx.createGain();
    this.sfxGain.connect(this.ctx.destination);
    this.musicGain.connect(this.ctx.destination);
    this.ambGain.connect(this.ctx.destination);
    this.applyVolumes();
    for (const list of Object.values(FILES)) for (const f of list) this.load(f);
  }

  private async load(f: string) {
    if (!this.ctx || this.buffers.has(f)) return;
    try {
      const r = await fetch(`audio/sfx/${f}`);
      if (!r.ok) return;
      const buf = await this.ctx.decodeAudioData(await r.arrayBuffer());
      this.buffers.set(f, buf);
    } catch {
      /* missing sound: stay silent */
    }
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.sfxGain.gain.value = this.settings.sfx;
    this.musicGain.gain.value = this.settings.music * 0.55;
    this.ambGain.gain.value = this.settings.sfx * 0.5;
  }

  play(name: Sfx, opts: { vol?: number; rate?: number } = {}) {
    if (!this.ctx) return;
    const now = performance.now();
    if (now - (this.last.get(name) ?? 0) < (name === 'arrive' ? 70 : 35)) return;
    this.last.set(name, now);
    const list = FILES[name];
    const buf = this.buffers.get(list[Math.floor(Math.random() * list.length)]);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (opts.rate ?? 1) * (0.96 + Math.random() * 0.08);
    const g = this.ctx.createGain();
    g.gain.value = (opts.vol ?? 1) * (VOL[name] ?? 0.8);
    src.connect(g).connect(this.sfxGain);
    src.start();
  }

  startMusic() {
    if (!this.ctx || this.music) return;
    const el = new Audio(`audio/${this.tracks[this.track]}`);
    el.crossOrigin = 'anonymous';
    this.music = el;
    this.musicSrc = this.ctx.createMediaElementSource(el);
    this.musicSrc.connect(this.musicGain);
    el.addEventListener('ended', () => this.nextTrack());
    el.play().catch(() => {});
  }

  private nextTrack() {
    if (!this.music) return;
    this.track = (this.track + 1) % this.tracks.length;
    this.music.src = `audio/${this.tracks[this.track]}`;
    this.music.play().catch(() => {});
  }

  /** City ambience loops, faded by intensity (0..1). */
  ambience(name: string, level: number) {
    if (!this.ctx) return;
    let a = this.amb.find((x) => x.el.dataset.n === name);
    if (!a && level > 0) {
      const el = new Audio(`audio/amb/${name}.ogg`);
      el.loop = true;
      el.dataset.n = name;
      const node = this.ctx.createMediaElementSource(el);
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      node.connect(gain).connect(this.ambGain);
      el.play().catch(() => {});
      a = { el, node, gain };
      this.amb.push(a);
    }
    if (a) a.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.4);
  }

  resume() {
    if (this.ctx?.state === 'suspended') this.ctx.resume();
  }
}

export const audio = new AudioSys();
export const sfx = (n: Sfx, o?: { vol?: number; rate?: number }) => audio.play(n, o);
