import { Renderer } from '../render/renderer';
import { Game, RunResult } from '../game/game';
import { LevelDef, ToolId, applySteps, planFromJSON, VEHICLE_COST, TOOL_GROUPS } from '../game/level';
import { LEVELS, CHAPTERS, DEMO, levelById, levelNum, nextLevel } from '../game/levels';
import { save, persist, record, totalStars, unlocked, rank, nextRank, RANKS } from '../game/progress';
import { pixImg, pixIcon, toolIcon, ToolIcon, PIX } from './icons';
import { audio, sfx } from '../audio';
import { heatFacts, HeatLayer, Fact, homeMoods, moodOf, worstPart } from '../game/analysis';
import { HEAT_LIVE_LEVEL, HEAT_COL } from '../game/game';
import { fmtTime, fmtMoney, fmtCo2, hash2 } from '../util';
import { LINE_COLORS, LineMode, VEHICLE_WORD } from '../sim/plan';
import { DEADLINE, SHOW_TIME, FAN_SPREAD, Person, TransitParts, LostCause, stopName, weatherAt, Weather, Forecast, DOCK_BIKES } from '../sim/sim';
import { STOP_COST, BASE_COST, HIRE_COST, planOffset } from '../sim/build';
import { thumbnail } from './thumb';
import { buildRegion, Region, ISLE_W, ISLE_H } from '../game/career';
import { WalkGrid } from '../sim/walk';
import { INTRO_ROAD } from '../render/renderer';

interface CareerView { g: Game; c: Region; walk?: WalkGrid; warming?: boolean; fit?: number; intro?: { start: number; lead: number; clouds: boolean; nextThud: number } }
import { nightness } from '../render/renderer';

type Screen = 'menu' | 'picker' | 'game';

const LINE_MODES: [ToolId, string][] = [['bus', 'bus'], ['station', 'train'], ['pier', 'ferry'], ['airport', 'plane']];
const LINE_ICON: Record<LineMode, string> = { bus: 'bus', train: 'train', intercity: 'train', ferry: 'ferry', air: 'plane' };

const TOOL_INFO: Record<ToolId, { name: string; icon: ToolIcon; key: string; short: string; desc: string }> = {
  road: { name: 'Road', icon: 'road', key: '', short: 'cars and buses', desc: 'Two-lane street. Cars and buses. People can cross it.' },
  highway: { name: 'Highway', icon: 'highway', key: '', short: 'fast; people cannot cross', desc: 'Fast, two lanes each way. People cannot cross it.' },
  roundabout: { name: 'Roundabout', icon: 'roundabout', key: '', short: 'on a junction · no waiting to cross', desc: 'Click where three or more roads meet. Cars only give way to cars heading for the same exit, so crossing flows keep moving.' },
  rail: { name: 'Rail', icon: 'rail', key: '', short: 'normal trains', desc: 'Double track for trains. Must cross roads by bridge.' },
  intercity: { name: 'Intercity', icon: 'ictrack', key: '', short: 'fast trains', desc: 'Fast track. A train line that runs only on intercity track gets intercity trains: much faster, 260 seats. Joins normal rail.' },
  path: { name: 'Path', icon: 'path', key: '', short: 'faster walking', desc: 'Footpath. People walk faster on it. Cheap and green.' },
  cycle: { name: 'Cycleway', icon: 'cycle', key: '', short: 'bikes go 3× walking pace', desc: 'Bike lane. Riders go 3× walking pace, but not in rain. People can walk on it too.' },
  solar: { name: 'Solar farm', icon: 'solar', key: '', short: 'cancels 600 kg CO₂', desc: 'Offsets 600 kg of CO₂ per rush hour. Needs a clear 3×2 area.' },
  wind: { name: 'Wind turbine', icon: 'wind', key: '', short: 'cancels 1,200 kg CO₂; windy ground', desc: 'Offsets 1,200 kg of CO₂ per rush hour. Only on windy ground: the coast or a ridge.' },
  dock: { name: 'Bike dock', icon: 'dock', key: '', short: '10 hire bikes', desc: 'Place on a ground cycleway. Holds 10 hire bikes. People ride from a dock near work to one near home.' },
  bus: { name: 'Bus stop', icon: 'bus', key: '', short: 'on a ground road', desc: 'Place on a ground road. Connect stops with the Lines tool.' },
  station: { name: 'Station', icon: 'station', key: '', short: 'on straight, level rail', desc: 'Place on a straight, level rail line.' },
  pier: { name: 'Pier', icon: 'pier', key: '', short: 'on the shore', desc: 'Place on the shore. Ferries sail between piers.' },
  airport: { name: 'Airport', icon: 'airport', key: '', short: 'clear 3×2 area', desc: 'Needs a clear 3×2 area. Planes fly between airports.' },
  line: { name: 'Lines', icon: 'line', key: 'L', short: '', desc: 'Click stops in order to make a line.<br>A bus, train, boat or plane then runs between them.<br>Add more vehicles in the Lines panel.' },
  erase: { name: 'Erase', icon: 'erase', key: 'X', short: '', desc: 'Drag to remove. Right-drag erases with any tool.' },
};

export class App {
  canvas: HTMLCanvasElement;
  r: Renderer;
  game: Game | null = null;
  demo: Game | null = null;
  screen: Screen = 'menu';
  /** Toolbar category whose list is open, and the tool last picked in each. */
  private openGroup: string | null = null;
  private lastTool: Record<string, ToolId> = {};
  ui: HTMLElement;
  tipEl: HTMLElement;
  toasts: HTMLElement;
  last = performance.now();
  fps = 60;
  fpsEl: HTMLElement | null = null;
  pickerChapter = 1;
  private career: CareerView | null = null;
  private regions = new Map<number, CareerView>();
  private careerEl: HTMLElement | null = null;
  private careerNav: ((d: number) => void) | null = null;
  modalOpen = false;
  private demoT = 0;

  constructor() {
    this.canvas = document.getElementById('game') as HTMLCanvasElement;
    this.r = new Renderer(this.canvas);
    this.ui = document.getElementById('ui')!;
    this.tipEl = document.getElementById('tip')!;
    this.toasts = document.getElementById('toasts')!;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.bindInput();
    audio.settings.music = save.settings.music;
    audio.settings.sfx = save.settings.sfx;
    // a click anywhere unlocks audio
    const unlock = () => { audio.init(); audio.resume(); removeEventListener('pointerdown', unlock); };
    addEventListener('pointerdown', unlock);
    this.showMenu();
    requestAnimationFrame((t) => this.loop(t));
  }

  resize() {
    this.r.resize(innerWidth, innerHeight, devicePixelRatio || 1);
    this.fitBar();
  }

  /** Centre the toolbar between the undo strip and the go button; shrink it if it would touch either. */
  private fitBar() {
    const tb = this.ui.querySelector('#toolbar') as HTMLElement | null;
    const side = this.ui.querySelector('#side'), go = this.ui.querySelector('#go');
    if (!tb || !side || !go) return;
    const sr = side.getBoundingClientRect();
    const l = sr.width && sr.top > innerHeight - 200 ? sr.right + 12 : 16, r = go.childElementCount ? go.getBoundingClientRect().left - 12 : innerWidth - 16;
    tb.style.left = `${(l + r) / 2}px`;
    tb.style.transform = `translateX(-50%) scale(${Math.min(1, (r - l) / Math.max(1, tb.offsetWidth))})`;
  }

  // ------------------------------------------------------------------ loop

  private updateAudio() {
    if (!audio.ctx) return;
    audio.setMusic(this.screen === 'game' ? 'game' : 'menu');
    const g = this.game;
    const sim = g?.sim;
    const night = sim ? nightness(sim.t) : 0;
    const level = this.screen === 'game' && !document.hidden ? 1 : 0;
    const rain = g && g.r.weather === 'rain' ? g.r.wetK : 0;
    audio.ambience('rain', level * 0.6 * rain);
    audio.ambience('birds', level * 0.55 * (1 - night) * (1 - rain));
    audio.ambience('crickets', level * 0.5 * night);
    audio.ambience('traffic', level * Math.min(0.7, (sim?.cars.length ?? 0) / 40));
  }

  loop(t: number) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.fps = this.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05;
    const g = this.game ?? (this.screen === 'picker' && this.career ? this.career.g : this.demo);
    if (g) {
      if (g === this.demo || g === this.career?.g) this.updateDemo(g, dt);
      g.update(dt);
      g.render();
      this.placeStations();
    }
    if (this.fpsEl) this.fpsEl.textContent = `${Math.round(this.fps)} fps`;
    this.updateAudio();
    requestAnimationFrame((tt) => this.loop(tt));
  }

  private updateDemo(d: Game, dt: number) {
    const cr = this.career;
    if (cr && d === cr.g) {
      if (cr.intro) {
        // the dive through the clouds, then the world builds itself; traffic starts once it stands
        const t = (performance.now() - cr.intro.start) / 1000;
        if (cr.intro.clouds && cr.fit) d.camTarget.scale = cr.fit * (0.5 + 0.5 * (1 - (1 - Math.min(1, t / 1.3)) ** 3));
        if (t > cr.intro.nextThud && t < cr.intro.lead + INTRO_ROAD + 0.4) { sfx('place', { vol: 0.35, rate: 0.9 + Math.random() * 0.4 }); cr.intro.nextThud = t + 0.14 + Math.random() * 0.08; }
        if (t < cr.intro.lead + INTRO_ROAD + 0.8) return;
        cr.intro = undefined;
      }
      if (d.sim?.done) d.stopRun();
      if (d.phase === 'run' || cr.warming) return;
      const sim = d.makeSim();
      if (cr.walk) { sim.walk = cr.walk; d.start(sim); return; }
      // first loop: build the walk fields a few at a time so the frame rate holds, then keep them for every later loop
      cr.warming = true;
      void (async () => {
        const lost: Person[] = [];
        for (let i = 0; i < sim.people.length; ) {
          i = sim.checkReach(i, performance.now() + 4, lost);
          if (i < sim.people.length) await new Promise(requestAnimationFrame);
        }
        cr.walk = sim.walk;
        cr.warming = false;
        if (d.phase !== 'run') d.start(sim);
      })();
      return;
    }
    this.demoT += dt;
    // slow orbit-like drift over the showcase town
    const { W, H } = d.world;
    d.camTarget.x = W / 2 + Math.sin(this.demoT * 0.05) * W * 0.18;
    d.camTarget.y = H / 2 + Math.cos(this.demoT * 0.04) * H * 0.18;
    if (d.phase !== 'run') d.start();
    if (d.sim && d.sim.done) { d.stopRun(); d.start(); }
  }

  // ------------------------------------------------------------------ input

  private bindInput() {
    const c = this.canvas;
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => { if (this.openGroup) { this.openGroup = null; if (this.game) this.renderToolbar(); } if (this.game && !this.modalOpen) { c.setPointerCapture(e.pointerId); this.game.pointerDown(e); } });
    c.addEventListener('pointermove', (e) => { if (this.game) { this.game.mouse.inside = true; if (!this.modalOpen) this.game.pointerMove(e); if (this.game.heat === 'people') this.moodTip(e.clientX, e.clientY); } });
    c.addEventListener('pointerup', (e) => { if (this.game && !this.modalOpen) this.game.pointerUp(e); });
    c.addEventListener('pointerleave', () => { if (this.game) { this.game.mouse.inside = false; this.tip(0, 0, null); } });
    c.addEventListener('wheel', (e) => { if (this.game && !this.modalOpen) { e.preventDefault(); this.game.zoomAt(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY); } }, { passive: false });
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (this.modalOpen) {
        if (e.key === 'Escape') this.closeTopModal();
        return;
      }
      if (this.screen === 'picker' && this.sheet) {
        if (e.key === 'Escape') this.closeSheet();
        return;
      }
      if (this.screen === 'picker' && this.careerNav) {
        if (e.key === 'ArrowLeft' || e.key === 'a') this.careerNav(-1);
        if (e.key === 'ArrowRight' || e.key === 'd') this.careerNav(1);
      }
      if (!this.game) return;
      if (e.key === 'Escape' && this.openGroup) { this.openGroup = null; this.renderToolbar(); return; }
      if (e.key === ' ' && !e.repeat) {
        e.preventDefault();
        if (this.game.phase === 'build') this.tryStart();
        else if (this.game.phase === 'run') { this.game.paused = !this.game.paused; this.refreshHud(); }
        return;
      }
      if (e.key === 'Escape' && !this.game.anchor && !this.game.lineDraft && !this.game.stroke) { this.pauseMenu(); return; }
      this.game.keyDown(e);
    });
    addEventListener('keyup', (e) => this.game?.keyUp(e));
    addEventListener('blur', () => this.game?.keys.clear());
  }

  // ------------------------------------------------------------------ helpers

  private fade(fn: () => void) {
    const f = document.createElement('div');
    f.className = 'fade-black';
    document.body.appendChild(f);
    requestAnimationFrame(() => f.classList.add('on'));
    setTimeout(() => {
      fn();
      f.classList.remove('on');
      setTimeout(() => f.remove(), 300);
    }, 270);
  }

  tip(x: number, y: number, html: string | null, bad = false) {
    if (!html) { this.tipEl.classList.add('hidden'); return; }
    this.tipEl.classList.remove('hidden');
    this.tipEl.classList.toggle('bad', bad);
    this.tipEl.innerHTML = html;
    this.tipEl.style.left = `${x}px`;
    this.tipEl.style.top = `${y}px`;
  }

  toast(msg: string, kind: 'info' | 'bad' = 'info') {
    if ([...this.toasts.children].some((c) => c.textContent === msg)) return;
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    t.textContent = msg;
    this.toasts.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 2200);
    while (this.toasts.children.length > 3) this.toasts.firstChild!.remove();
  }

  private modal(html: string, cls = 'modal'): HTMLElement {
    const w = document.createElement('div');
    w.className = 'modal-wrap';
    w.innerHTML = `<div class="panel ${cls}">${html}</div>`;
    this.ui.appendChild(w);
    this.modalOpen = true;
    sfx('open');
    this.tip(0, 0, null);
    return w;
  }
  private closeModal(w: HTMLElement) {
    w.remove();
    this.modalOpen = !!this.ui.querySelector('.modal-wrap');
    sfx('close');
  }
  closeTopModal() {
    const all = this.ui.querySelectorAll('.modal-wrap');
    const top = all[all.length - 1] as HTMLElement | undefined;
    if (top && !top.dataset.sticky) this.closeModal(top);
  }

  private bindButtons(root: HTMLElement) {
    root.querySelectorAll('button').forEach((b) => {
      b.addEventListener('mouseenter', () => sfx('hover'));
      b.addEventListener('click', () => sfx('click'));
    });
  }

  // ------------------------------------------------------------------ menu

  showMenu() {
    this.screen = 'menu';
    this.game = null;
    this.ui.innerHTML = '';
    this.ui.classList.remove('heat-mode');
    if (!this.demo) {
      const def = levelById(30) ?? LEVELS[LEVELS.length - 1];
      const d = new Game(def, this.r, { changed() {}, tick() {}, finished() {}, toast() {}, tip() {} });
      applySteps(d.world, d.plan, def, def.solution);
      d.world.net = d.plan.net;
      this.r.world.net = d.plan.net;
      this.r.networkChanged();
      d.camTarget.scale = Math.max(2, d.camTarget.scale + 1);
      d.speed = 1;
      d.showcase = true;
      this.demo = d;
    } else {
      this.r.setWorld(this.demo.world);
      this.r.networkChanged();
    }
    const el = document.createElement('div');
    el.className = 'screen menu';
    el.innerHTML = `${logo()}
      <div class="menu-main">
        <button class="play-big" data-a="play">${pixImg('play', INK, 5)} Play</button>
        <div class="menu-icons">
          <button class="rbtn" data-a="settings" title="Settings">${pixImg('gear', LT, 4)}</button>
          <button class="rbtn" data-a="credits" title="Credits">${pixImg('speaker', LT, 4)}</button>
          ${window.desktop ? `<button class="rbtn" data-a="quit" title="Quit">${pixImg('back', LT, 4)}</button>` : ''}
        </div>
      </div>
      <div class="menu-rank"><span class="medal">${pixImg('star', INK, 3)}</span><b>${totalStars()}</b><span>${rank()}</span></div>`;
    this.ui.appendChild(el);
    this.bindButtons(el);
    el.querySelector('[data-a=play]')!.addEventListener('click', () => this.showPicker(true));
    el.querySelector('[data-a=settings]')!.addEventListener('click', () => this.settings());
    el.querySelector('[data-a=credits]')!.addEventListener('click', () => this.credits());
    el.querySelector('[data-a=quit]')?.addEventListener('click', () => window.desktop!.quit());
  }

  // ------------------------------------------------------------------ picker

  /** The level the career map opens on: the last one played, or once that is cleared the next open one after it. */
  private careerTarget() {
    const last = save.last !== undefined ? levelById(save.last) : undefined;
    if (last && unlocked(last.id) && !save.levels[last.id]?.done) return last;
    const from = last ? LEVELS.indexOf(last) + 1 : 0;
    return [...LEVELS.slice(from), ...LEVELS.slice(0, from)].find((l) => unlocked(l.id) && !save.levels[l.id]?.done) ?? last ?? LEVELS[0];
  }

  /** The career: one island cluster per chapter, every level a stop on the road across it. From the menu it opens through the clouds. */
  showPicker(clouds = false) {
    this.screen = 'picker';
    this.sheet = null;
    this.game = null;
    this.ui.innerHTML = '';
    this.ui.classList.remove('heat-mode');
    const target = this.careerTarget();
    const stars = totalStars(), nr = nextRank(stars);
    const prev = [...RANKS].reverse().find(([n]) => n <= stars)?.[0] ?? 0;
    const hue = (id: number) => LINE_HUE[(id - 1) % LINE_HUE.length];
    const chOpen = (id: number) => LEVELS.some((l) => l.chapter === id && unlocked(l.id));
    const el = document.createElement('div');
    el.className = 'screen career world';
    el.innerHTML = `<div class="career-head">
        <div class="hl"><button class="rbtn" data-a="back" title="Back">${pixImg('back', LT, 4)}</button><button class="rbtn" data-a="all" title="All levels">${pixImg('grid', LT, 4)}</button></div>
        <div class="rankbar dark"><span class="medal">${pixImg('star', INK, 3)}</span><b>${stars}</b><div><span>${rank(stars)}</span><i><em style="width:${nr ? ((stars - prev) / (nr.at - prev)) * 100 : 100}%"></em></i></div></div>
      </div>
      <button class="side prev" data-d="-1"></button>
      <button class="side next" data-d="1"></button>
      <div class="chnav dark">${CHAPTERS.map((ch) => `<button class="nv ${chOpen(ch.id) ? '' : 'locked'}" data-ch="${ch.id}" style="--c:${chOpen(ch.id) ? hue(ch.id) : '#3a4459'}" data-name="${ch.name}"><img src="${toolIcon(CH_ICON[ch.id - 1], 2)}"><span class="nvn"></span></button>`).join('')}</div>
      <div class="stations"></div>
      <div class="peek hidden"></div>`;
    this.ui.appendChild(el);
    this.careerEl = el;
    const stations = el.querySelector('.stations') as HTMLElement, peek = el.querySelector('.peek') as HTMLElement;
    let hideT = 0;
    const show = (ch: number) => {
      this.pickerChapter = ch;
      let cr = this.regions.get(ch);
      const fresh = !cr;
      if (!cr) {
        const c = buildRegion(ch);
        const g = new Game(c.def, this.r, { changed() {}, tick() {}, finished() {}, toast() {}, tip() {} });
        applySteps(g.world, g.plan, c.def, c.def.solution);
        g.world.net = g.plan.net;
        g.showcase = true;
        g.speed = 1;
        cr = { g, c };
        this.regions.set(ch, cr);
      }
      this.career = cr;
      const g = cr.g;
      if (g.phase === 'run') g.stopRun();
      // a new Game has just set its world on the renderer
      if (!fresh && this.r.world !== g.world) this.r.setWorld(g.world);
      this.r.world.net = g.plan.net;
      this.r.networkChanged();
      const dive = first && clouds, lead = dive ? 0.85 : 0.25;
      const reach = this.r.startIntro((cr.c.def.solution[0] as { pts: [number, number][] }).pts.map(([x, y]) => ({ x, y })), lead);
      cr.intro = { start: performance.now(), lead, clouds: dive, nextThud: lead };
      const dpr = this.r.dpr, nativeW = (ISLE_W + ISLE_H) * 16 + 40, nativeH = (ISLE_W + ISLE_H) * 8 + 40;
      const s = Math.max(1, Math.floor(Math.min((innerWidth - 160) * dpr / nativeW, (innerHeight - 210) * dpr / nativeH) * 4) / 4);
      cr.fit = s;
      const s0 = cr.intro.clouds ? s * 0.5 : s;
      g.camTarget = { x: ISLE_W / 2, y: ISLE_H / 2, scale: s0 };
      g.scaleF = s0;
      this.r.cam = { x: ISLE_W / 2, y: ISLE_H / 2, zoom: s0 / dpr };
      stations.innerHTML = cr.c.nodes.map((n) => {
        const l = levelById(n.id)!, p = save.levels[l.id], on = unlocked(l.id);
        const cls = p?.done ? 'done' : on ? 'open' : 'locked';
        return `<button class="stn here ${cls} ${l === target ? 'cur' : ''}" data-id="${l.id}" style="--c:${on ? hue(ch) : '#5c6780'};--d:${(reach(n.x, n.y) + 0.1).toFixed(2)}s"><b>${levelNum(l)}</b>${p?.done ? `<span class="sd">${[1, 2, 3].map((k) => `<i class="${p.stars >= k ? 'on' : ''}"></i>`).join('')}</span>` : ''}<span class="nm ${n.below ? 'below' : ''}">${l.name}</span></button>`;
      }).join('');
      stations.style.animation = 'none'; void stations.offsetWidth; stations.style.animation = '';
      const ls = LEVELS.filter((l) => l.chapter === ch), got = ls.reduce((t, l) => t + (save.levels[l.id]?.stars ?? 0), 0);
      el.querySelectorAll<HTMLElement>('.nv').forEach((b) => {
        const on = +b.dataset.ch! === ch;
        b.classList.toggle('on', on);
        (b.querySelector('.nvn') as HTMLElement).innerHTML = on ? `<b>${CHAPTERS[ch - 1].name}</b><span>${pixImg('star', '#ffd23f', 2)} ${got}/${ls.length * 3}</span>` : '';
      });
      // each side button shows the region it leads to
      for (const [sel, n] of [['.prev', ch - 1], ['.next', ch + 1]] as const) {
        const b = el.querySelector(sel) as HTMLElement, info = CHAPTERS[n - 1];
        b.classList.toggle('gone', !info);
        if (!info) continue;
        const open = chOpen(n);
        b.classList.toggle('locked', !open);
        b.classList.toggle('new', open && !LEVELS.some((l) => l.chapter === n && save.levels[l.id]?.done));
        b.style.setProperty('--c', open ? hue(n) : '#5c6780');
        b.innerHTML = `<span class="ar">${pixImg('back', LT, 3)}</span><span class="si"><img src="${toolIcon(CH_ICON[n - 1], 2)}">${open ? '' : `<i>${pixImg('lock', LT, 3)}</i>`}</span><b>${info.name}</b>`;
      }
      stations.querySelectorAll<HTMLElement>('.stn').forEach((b) => {
        const l = levelById(+b.dataset.id!)!;
        b.addEventListener('mouseenter', () => {
          clearTimeout(hideT);
          sfx('hover');
          const p = save.levels[l.id], on = unlocked(l.id);
          peek.innerHTML = `<div class="card ${on ? '' : 'locked'}"><span class="cd-th" style="background-image:url(${thumbnail(l)})"><span class="n">${levelNum(l)}</span>${on && !p?.done ? '<em>NEW</em>' : ''}${on ? '' : `<span class="lockico">${pixImg('lock', '#fff6e5', 5)}</span>`}</span><span class="cd-t">${l.name}</span><span class="cd-s">${[1, 2, 3].map((k) => pixImg('star', p && p.stars >= k ? '#ffd23f' : '#e6dccb', 3)).join('')}</span></div>`;
          const r = b.getBoundingClientRect(), right = r.left > innerWidth - 330;
          peek.style.left = `${right ? r.left - 284 : r.right + 16}px`;
          peek.style.top = `${Math.min(innerHeight - 270, Math.max(90, r.top - 110))}px`;
          peek.classList.remove('hidden');
          peek.style.animation = 'none'; void peek.offsetWidth; peek.style.animation = '';
        });
        b.addEventListener('mouseleave', () => { hideT = window.setTimeout(() => peek.classList.add('hidden'), 100); });
        b.addEventListener('click', () => {
          if (!unlocked(l.id)) { sfx('invalid'); this.toast('Clear an earlier level to unlock this one'); return; }
          sfx('click');
          this.fade(() => this.startLevel(l));
        });
      });
      peek.classList.add('hidden');
      first = false;
      this.placeStations();
    };
    let first = true;
    if (clouds) {
      // a bank of clouds over the screen that parts outward as the camera dives in
      const cl = document.createElement('div');
      cl.className = 'clouds';
      const puffs: string[] = [];
      for (let i = 0; i < 22; i++) {
        const x = (i < 16 ? (i % 4) / 3 : 0.3 + hash2(i, 1) * 0.4) * 100 + (hash2(i, 2) - 0.5) * 16, y = (i < 16 ? Math.floor(i / 4) / 3 : 0.3 + hash2(i, 3) * 0.4) * 100 + (hash2(i, 4) - 0.5) * 14;
        const dx = x - 50 || 1, dy = y - 50 || 1, m = Math.hypot(dx, dy);
        puffs.push(`<i style="left:${x}%;top:${y}%;--w:${170 + hash2(i, 5) * 200}px;--dx:${(dx / m) * 95}vw;--dy:${(dy / m) * 95}vh;--del:${((1 - m / 70) * 0.15 + hash2(i, 6) * 0.1).toFixed(2)}s"></i>`);
      }
      cl.innerHTML = puffs.join('');
      el.appendChild(cl);
      sfx('open');
      // build the region under full cloud, then part the clouds over it
      requestAnimationFrame(() => setTimeout(() => {
        show(target.chapter);
        cl.classList.add('go');
        setTimeout(() => cl.remove(), 1500);
      }));
    } else show(target.chapter);
    this.careerNav = (d: number) => {
      const n = this.pickerChapter + d;
      if (n < 1 || n > CHAPTERS.length || n === this.pickerChapter) return;
      if (!chOpen(n)) { sfx('invalid'); this.toast(DEMO && !LEVELS.some((l) => l.chapter === n) ? 'The full game has 9 regions and 67 levels' : 'Clear earlier levels to open this region'); return; }
      sfx('click');
      this.fade(() => show(n));
    };
    el.querySelectorAll<HTMLElement>('[data-d]').forEach((b) => b.addEventListener('click', () => this.careerNav!(+b.dataset.d!)));
    el.querySelectorAll<HTMLElement>('.nv').forEach((b) => b.addEventListener('click', () => this.careerNav!(+b.dataset.ch! - this.pickerChapter)));
    this.bindButtons(el.querySelector('.career-head') as HTMLElement);
    el.querySelector('[data-a=back]')!.addEventListener('click', () => this.fade(() => { this.showMenuBackground(); this.showMenu(); }));
    el.querySelector('[data-a=all]')!.addEventListener('click', () => this.allLevels(el, (ch) => this.careerNav!(ch - this.pickerChapter)));
  }

  private sheet: HTMLElement | null = null;

  /** Every level at a glance, chapter by chapter, for when the player wants to find what is left rather than follow the road. */
  private allLevels(host: HTMLElement, goRegion: (ch: number) => void) {
    if (this.sheet) { this.closeSheet(); return; }
    sfx('open');
    const hue = (id: number) => LINE_HUE[(id - 1) % LINE_HUE.length];
    const todo = (l: LevelDef) => unlocked(l.id) && (save.levels[l.id]?.stars ?? 0) < 3;
    const n = LEVELS.filter(todo).length;
    const el = document.createElement('div');
    el.className = 'sheet';
    el.innerHTML = `<div class="sh-bar dark">
        <button class="sh-f on" data-f="all">${pixImg('grid', LT, 3)}<b>${LEVELS.length}</b></button>
        <button class="sh-f" data-f="todo">${pixImg('star', '#ffd23f', 3)}<b>${n}</b><span>to do</span></button>
        <button class="rbtn sm" data-a="x" title="Close">${pixImg('cross', LT, 3)}</button>
      </div>
      <div class="sh-body">${CHAPTERS.filter((ch) => LEVELS.some((l) => l.chapter === ch.id)).map((ch) => {
        const ls = LEVELS.filter((l) => l.chapter === ch.id), got = ls.reduce((t, l) => t + (save.levels[l.id]?.stars ?? 0), 0), open = ls.some((l) => unlocked(l.id));
        return `<section style="--c:${open ? hue(ch.id) : '#5c6780'}" class="${open ? '' : 'locked'} ${ls.some(todo) ? 'has' : ''}">
          <button class="sh-ch" data-ch="${ch.id}"><span class="rg-i"><img src="${toolIcon(CH_ICON[ch.id - 1], 2)}"></span><b>${ch.name}</b><span class="st">${pixImg('star', '#ffd23f', 2)} ${got}/${ls.length * 3}</span></button>
          <div class="sh-row">${ls.map((l) => {
            const p = save.levels[l.id], on = unlocked(l.id), stars = p?.stars ?? 0;
            return `<button class="at ${on ? (p?.done ? (stars >= 3 ? 'full' : 'done') : 'new') : 'locked'} ${todo(l) ? 'todo' : ''}" data-id="${l.id}"><span class="cd-th" style="background-image:url(${thumbnail(l)})"><span class="n">${levelNum(l)}</span>${on ? '' : `<span class="lockico">${pixImg('lock', '#fff6e5', 4)}</span>`}</span><span class="at-t">${l.name}</span><span class="at-s">${[1, 2, 3].map((k) => `<i class="${stars >= k ? 'on' : ''}"></i>`).join('')}</span></button>`;
          }).join('')}</div></section>`;
      }).join('')}</div>`;
    host.appendChild(el);
    this.sheet = el;
    el.querySelectorAll<HTMLElement>('.sh-f').forEach((b) => b.addEventListener('click', () => {
      sfx('toggle');
      el.querySelectorAll('.sh-f').forEach((x) => x.classList.toggle('on', x === b));
      el.classList.toggle('only-todo', b.dataset.f === 'todo');
    }));
    el.querySelector('[data-a=x]')!.addEventListener('click', () => this.closeSheet());
    el.querySelectorAll<HTMLElement>('.sh-ch').forEach((b) => b.addEventListener('click', () => { this.closeSheet(); goRegion(+b.dataset.ch!); }));
    el.querySelectorAll<HTMLElement>('.at').forEach((b) => {
      b.addEventListener('mouseenter', () => sfx('hover'));
      b.addEventListener('click', () => {
        const l = levelById(+b.dataset.id!)!;
        if (!unlocked(l.id)) { sfx('invalid'); this.toast('Clear an earlier level to unlock this one'); return; }
        sfx('click');
        this.sheet = null;
        this.fade(() => this.startLevel(l));
      });
    });
  }

  private closeSheet() {
    const el = this.sheet;
    if (!el) return;
    this.sheet = null;
    sfx('close');
    el.classList.add('out');
    setTimeout(() => el.remove(), 200);
  }

  /** Pin the career stations to the world as the camera moves. */
  private placeStations() {
    const el = this.careerEl, cr = this.career;
    if (!el || !cr || this.screen !== 'picker') return;
    const pos = cr.c.nodes.map((n) => this.r.worldToScreen(n.x, n.y));
    const taken: number[][] = pos.map(([x, y]) => [x - 20, y - 20, x + 20, y + 30]);
    const stns = [...el.querySelectorAll<HTMLElement>('.stn')];
    stns.forEach((b, i) => { b.style.transform = `translate(${pos[i][0]}px, ${pos[i][1]}px)`; });
    // name labels: the current stop first, then the rest in order; a label that would overlap one already shown waits for hover
    const order = stns.map((_, i) => i).sort((a, b) => +stns[b].classList.contains('cur') - +stns[a].classList.contains('cur') || a - b);
    for (const i of order) {
      const nm = stns[i].querySelector('.nm') as HTMLElement;
      const w = (nm.dataset.w ??= String(nm.offsetWidth + 8)), [x, y] = pos[i], top = y + (nm.classList.contains('below') ? 30 : -50);
      const r = [x - +w / 2, top, x + +w / 2, top + 30];
      const hit = taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]);
      nm.classList.toggle('hid', hit);
      if (!hit) taken.push(r);
    }
  }

  private showMenuBackground() {
    if (this.demo) { this.r.setWorld(this.demo.world); this.r.networkChanged(); }
  }

  // ------------------------------------------------------------------ level

  startLevel(def: LevelDef, keepDesign = true) {
    this.screen = 'game';
    save.last = def.id;
    persist();
    this.ui.innerHTML = '';
    this.ui.classList.remove('heat-mode');
    const savedJ = keepDesign ? save.designs[def.id] : undefined;
    let saved = undefined;
    if (savedJ) { try { saved = planFromJSON(savedJ); } catch { saved = undefined; } }
    this.game = new Game(def, this.r, {
      changed: () => this.refreshHud(),
      tick: () => this.refreshClock(),
      finished: (r) => this.finished(r),
      toast: (m, k) => this.toast(m, k),
      tip: (x, y, h, b) => this.tip(x, y, h, b),
    }, saved);
    this.buildHud();
    this.briefing(def);
  }

  private buildHud() {
    const g = this.game!;
    const def = g.def;
    const ui = this.ui;
    const show = def.showTime ?? SHOW_TIME;
    ui.innerHTML = `
      <div id="hud-top" class="dark">
        <span class="lv-badge" style="background:${LINE_HUE[(def.chapter - 1) % LINE_HUE.length]}">${levelNum(def)}</span><span class="lv-name">${def.name}</span>
        <i class="hsep"></i>
        <span class="time"></span>${def.forecast ? '<span class="wx"></span>' : ''}
        <div class="tl" title="Everyone home by 6:30 PM"><div class="fill t"></div>${wetBands(def.forecast)}${def.fans && show < DEADLINE ? `<i class="mark show" style="left:${(show / DEADLINE) * 100}%" title="The show starts at ${fmtTime(show)}"></i>` : ''}<span class="flag">${pixImg('flag', '#e5484d', 2)}</span></div>
        <span class="hn" title="Workers home">${pixImg('house', '#2fbf71', 3)}<b class="home-n"></b><small>/${this.workerCount(def)}</small></span>
        ${def.fans ? `<span class="hn fan" title="Fans at the show by ${fmtTime(show)}">${pixImg('star', '#a77be6', 3)}<b class="fan-n"></b><small>/${def.fans}</small></span>` : ''}
        <i class="hsep"></i>
        <div class="hbud" title="3 stars at ${fmtMoney(def.star3)} or less, 2 stars at ${fmtMoney(def.star2)} or less"><div class="row"><b class="spent"></b><small>/ ${short(def.budget)}</small></div>
          <div class="bbar"><div class="fill b"></div><i class="s3" style="left:${(def.star3 / def.budget) * 100}%"></i><i class="s2" style="left:${(def.star2 / def.budget) * 100}%"></i></div></div>
        <div class="extra"></div>
      </div>
      <button class="rbtn dark" id="menu-btn" data-a="menu" title="Menu (Esc)">${pixImg('gear', LT, 4)}</button>
      <div id="rail" class="dark"><button data-a="undo" title="Undo (Ctrl+Z)">${pixImg('undo', LT, 3)}</button><button data-a="redo" title="Redo (Ctrl+Y)">${pixImg('redo', LT, 3)}</button><button data-a="clear" title="Clear design (undo brings it back)">${pixImg('bin', LT, 3)}</button><button data-a="info" title="Level briefing">${pixImg('info', LT, 3)}</button></div>
      <div id="side">${def.incentives ? '<div class="dark incent"></div>' : ''}<div class="dark lines hidden"></div></div>
      <div id="toolbar"></div>
      <div id="go"></div>
      ${save.settings.showFps ? '<div id="fps" style="position:fixed;left:16px;top:84px;color:#fff;font-weight:800;text-shadow:0 1px 2px #000"></div>' : ''}`;
    this.fpsEl = ui.querySelector('#fps');
    ui.querySelector('[data-a=menu]')!.addEventListener('click', () => this.pauseMenu());
    ui.querySelector('[data-a=undo]')!.addEventListener('click', () => g.undo());
    ui.querySelector('[data-a=redo]')!.addEventListener('click', () => g.redo());
    ui.querySelector('[data-a=clear]')!.addEventListener('click', () => g.clear());
    ui.querySelector('[data-a=info]')!.addEventListener('click', () => this.briefing(def));
    this.bindButtons(ui.querySelector('#rail') as HTMLElement);
    this.refreshHud();
  }

  private workerCount(def: LevelDef) {
    return def.buildings.reduce((s, b) => s + (b[0] === 'office' || b[0] === 'tower' ? b[5] : 0), 0) + (def.events ?? []).reduce((s, e) => s + e.workers, 0);
  }

  refreshHud() {
    const g = this.game;
    if (!g) return;
    const def = g.def;
    const cost = g.cost();
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement | null;
    const spent = q('#hud-top .spent');
    if (spent) { spent.textContent = short(cost); spent.classList.toggle('over', cost > def.budget); }
    const bf = q('#hud-top .fill.b');
    if (bf) { bf.style.width = `${Math.min(100, (cost / def.budget) * 100)}%`; bf.classList.toggle('over', cost > def.budget); }
    q('#hud-top .s3')?.classList.toggle('lost', cost > def.star3);
    q('#hud-top .s2')?.classList.toggle('lost', cost > def.star2);
    const extra = q('#hud-top .extra');
    if (extra) {
      const parts: [string, string, number, number][] = [];
      if (def.maxTrees !== undefined) parts.push([pixImg('leaf', '#2fbf71', 2), 'Protected trees cut', g.treesCut(), def.maxTrees]);
      if (def.limits?.stops !== undefined) parts.push([pixImg('bus' in PIX ? 'bus' : 'warn', '#ffd23f', 2), 'Stops', g.stopsUsed(), def.limits.stops]);
      if (def.limits?.vehicles !== undefined) parts.push([pixImg('car', '#ffd23f', 2), 'Vehicles on lines', g.vehiclesUsed(), def.limits.vehicles]);
      if (def.limits?.lines !== undefined) parts.push([pixImg('warn', '#ffd23f', 2), 'Lines', g.plan.lines.size, def.limits.lines]);
      for (const [k, v] of Object.entries(def.limits?.tiles ?? {})) parts.push([`<img class="pix" src="${toolIcon(TOOL_INFO[k as ToolId]?.icon ?? 'road', 1)}">`, `${cap(k)} tiles`, Math.round(g.tilesUsed(k as any)), v]);
      extra.innerHTML = parts.map(([ic, t, n, m]) => `<span class="xc ${n > m ? 'over' : n === m ? 'full' : ''}" title="${t}: ${n} of ${m}">${ic}<b>${n}</b><small>/${m}</small></span>`).join('')
        + (def.maxCo2 !== undefined ? `<span class="xc co2w">${pixImg('cloud', '#b9a3e0', 2)}<b class="co2"></b><small>/${short(def.maxCo2).slice(1)}</small></span>` : '');
    }
    this.refreshClock();
    this.renderToolbar();
    this.renderGo();
    this.renderLines();
    this.renderIncentives();
    if (g.phase === 'build') {
      save.designs[def.id] = g.plan.toJSON() as any;
      persist();
    }
  }

  private renderToolbar() {
    const g = this.game!;
    const tb = this.ui.querySelector('#toolbar') as HTMLElement;
    if (!tb) return;
    if (g.phase === 'done') tb.innerHTML = '';
    if (g.phase !== 'build') return;
    const tools = TOOL_GROUPS.flatMap((gr) => gr.tools).filter((t) => g.def.tools.includes(t));
    const keyOf = new Map<ToolId, string>();
    let num = 0;
    for (const t of tools) keyOf.set(t, TOOL_INFO[t].key || String(++num));
    const price = (t: ToolId) => {
      const p = STOP_COST[t as keyof typeof STOP_COST] ?? BASE_COST[t as keyof typeof BASE_COST];
      return p ? `${fmtMoney(p)}${BASE_COST[t as keyof typeof BASE_COST] ? ' a tile' : ''}` : '';
    };
    const costOf = (t: ToolId) => { const p = STOP_COST[t as keyof typeof STOP_COST] ?? BASE_COST[t as keyof typeof BASE_COST]; return p ? short(p) : ''; };
    const plain = (t: ToolId) => {
      const info = TOOL_INFO[t];
      const modes = t === 'line' ? LINE_MODES.filter(([stop]) => tools.includes(stop)).map(([, icon]) => pixImg(icon, '#5b6b84', 1)).join('') : '';
      const tipHtml = `<b>${info.name} <span style="opacity:.6">· ${keyOf.get(t)}</span></b><div class="sub">${info.desc}</div>`;
      return `<button class="tool ${g.tool === t ? 'active' : ''}" data-t="${t}" data-tip="${tipHtml.replace(/"/g, '&quot;')}"><span class="key">${keyOf.get(t)}</span><img src="${toolIcon(info.icon, 2)}"><span class="name">${info.name}</span>${modes ? `<span class="modes">${modes}</span>` : ''}</button>`;
    };
    const cats = TOOL_GROUPS.filter((gr) => gr.label !== 'Tools').map((gr) => {
      const ts = gr.tools.filter((t) => tools.includes(t));
      if (!ts.length) return '';
      if (ts.includes(g.tool)) this.lastTool[gr.label] = g.tool;
      const shown = ts.includes(this.lastTool[gr.label]) ? this.lastTool[gr.label] : ts[0];
      const label = gr.label === 'Walk & bike' && ts.length === 1 ? 'Walk' : gr.label;
      const open = this.openGroup === gr.label && ts.length > 1;
      const list = open ? `<div class="flyout"><div class="fl-h" style="color:${gr.col}">${label}</div>${ts.map((t) => `<button class="fl-row ${g.tool === t ? 'on' : ''}" data-t="${t}"><span class="fl-ic"><img src="${toolIcon(TOOL_INFO[t].icon, 2)}"></span><span class="fl-t"><b>${TOOL_INFO[t].name}</b><span>${[price(t), TOOL_INFO[t].short].filter(Boolean).join(' · ')}</span></span><span class="fl-k">${keyOf.get(t)}</span></button>`).join('')}</div>` : '';
      return `<div class="cat-wrap">${list}<button class="tool cat ${ts.includes(g.tool) ? 'active' : ''} ${open ? 'open' : ''}" data-cat="${gr.label}" ${ts.length === 1 ? `data-t="${ts[0]}"` : ''}>${ts.includes(g.tool) && !open && costOf(g.tool) ? `<span class="cost">${costOf(g.tool)}</span>` : ''}${ts.length > 1 ? '<span class="more">▲</span>' : `<span class="key">${keyOf.get(ts[0])}</span>`}<img src="${toolIcon(TOOL_INFO[shown].icon, 2)}"><span class="name">${label === 'Clean power' ? 'Power' : label}</span><span class="cbar" style="background:${gr.col}"></span></button></div>`;
    }).join('');
    const rest = (['line', 'erase'] as ToolId[]).filter((t) => tools.includes(t)).map(plain).join('');
    const html = `<div class="tools cats">${cats}</div>${rest ? `<div class="tools">${rest}</div>` : ''}`;
    const raised = g.def.features?.includes('raised');
    tb.innerHTML = `${raised ? `<div class="level-toggle"><button class="${g.raised ? '' : 'on'}" data-l="0">Ground</button><button class="${g.raised ? 'on' : ''}" data-l="1">Raised</button><div class="hint">Q to switch</div></div>` : ''}${html}`;
    tb.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.addEventListener('click', () => { this.openGroup = null; g.setTool(b.dataset.t as ToolId); this.renderToolbar(); }));
    tb.querySelectorAll<HTMLElement>('.cat:not([data-t])').forEach((b) => b.addEventListener('click', () => { this.openGroup = this.openGroup === b.dataset.cat ? null : b.dataset.cat!; sfx('click'); this.renderToolbar(); }));
    tb.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => { if ((+(b as HTMLElement).dataset.l! === 1) !== g.raised) g.toggleRaised(); }));
    tb.querySelectorAll('button').forEach((b) => b.addEventListener('mouseenter', () => sfx('hover')));
    tb.querySelectorAll<HTMLElement>('[data-tip]').forEach((b) => {
      b.addEventListener('mouseenter', () => { const r = b.getBoundingClientRect(); this.tip(r.left - 18, r.top - 14 - 92, b.dataset.tip!); });
      b.addEventListener('mouseleave', () => this.tip(0, 0, null));
    });
    this.fitBar();
  }

  private renderGo() {
    const g = this.game!;
    const go = this.ui.querySelector('#go') as HTMLElement;
    const tb = this.ui.querySelector('#toolbar') as HTMLElement;
    if (!go || !tb) return;
    if (g.phase === 'build') {
      const block = g.startBlock(), js = g.joinStats();
      const k = js ? js.n / js.m : 1, C = 2 * Math.PI * 58;
      go.innerHTML = `<div class="start ${block ? 'off' : ''}" title="${block ?? 'Start rush hour (Space)'}">
        <svg width="136" height="136" viewBox="0 0 136 136"><circle cx="68" cy="68" r="58" class="rg-bg"/><circle cx="68" cy="68" r="58" class="rg" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - k)}" transform="rotate(-90 68 68)"/></svg>
        <button class="rbtn go" data-a="start" aria-label="Start rush hour">${pixImg('play', block ? '#8a94a8' : INK, 6)}</button>
        ${block && js ? `<span class="need">${pixImg('car', INK, 2)}${js.m - js.n}</span>` : ''}</div>`;
      go.querySelector('[data-a=start]')!.addEventListener('click', () => this.tryStart());
    } else if (g.phase === 'run') {
      go.innerHTML = '';
      const sp = g.paused ? 0 : g.speed;
      const b = (s: number, ic: string, t: string) => `<button class="${sp === s ? 'on' : ''}" data-s="${s}" title="${t}">${pixImg(ic, sp === s ? INK : LT, 3)}</button>`;
      tb.innerHTML = `<div class="dark runbar">${b(0, 'pause', 'Pause (Space)')}${b(1, 'play', 'Normal speed')}${b(3, 'ff', 'Fast')}${b(8, 'fff', 'Fastest')}
        ${levelNum(g.def) >= levelNum(levelById(HEAT_LIVE_LEVEL)!) ? `<i class="hsep"></i><button class="heat-live ${g.heatLive ? 'on' : ''}" data-a="heat" title="Show where traffic builds up (H)">${HEAT_COL.map((c) => `<i style="background:${c}"></i>`).join('')}</button>` : ''}
        <i class="hsep"></i><button data-a="stop" title="Back to building">${pixImg('stop', LT, 3)}</button></div>`;
      tb.querySelectorAll('[data-s]').forEach((el) => el.addEventListener('click', () => {
        const s = +(el as HTMLElement).dataset.s!;
        if (s === 0) g.paused = true; else { g.paused = false; g.speed = s; }
        sfx('click');
        this.renderGo();
      }));
      tb.querySelector('[data-a=stop]')!.addEventListener('click', () => { sfx('click'); g.stopRun(); });
      tb.querySelector('[data-a=heat]')?.addEventListener('click', () => { sfx('toggle'); g.heatLive = !g.heatLive; this.renderGo(); });
    } else go.innerHTML = '';
    this.fitBar();
  }

  private renderIncentives() {
    const g = this.game!, el = this.ui.querySelector('.incent') as HTMLElement | null;
    if (!el) return;
    const on = g.plan.hire, edit = g.phase === 'build';
    el.innerHTML = `<div class="line-row ${on ? 'on' : ''}" title="Cheap bike hire: twice as many people hire a bike from a dock, and the ride feels cheaper. One-off ${fmtMoney(HIRE_COST)}."><div class="sw" style="background:#26a37a">${pixImg('bike', '#ffffff', 2)}</div><span class="lv"><b>×2</b></span><span class="lw">${pixImg('coin', '#c98a12', 2)}<b>${fmtMoney(HIRE_COST)}</b></span>${edit ? `<button class="${on ? 'edit on' : 'add'}" data-hire title="${on ? 'Cancel bike hire' : 'Fund bike hire'}">${pixImg(on ? 'check' : 'plus', on ? '#26a37a' : '#24324a', 2)}</button>` : on ? pixImg('check', '#26a37a', 2) : ''}</div>`;
    el.querySelector('[data-hire]')?.addEventListener('click', () => g.setHire(!on));
  }

  private renderLines() {
    const g = this.game!;
    const el = this.ui.querySelector('.lines') as HTMLElement;
    if (!el) return;
    const lines = [...g.plan.lines.values()];
    const hasTransit = g.def.tools.includes('line');
    if (!hasTransit || (!lines.length && g.phase !== 'build')) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const runs = g.runs;
    el.innerHTML = lines.length ? lines.map((l) => {
      const run = runs.find((r) => r.line.id === l.id);
      const bad = run && !run.ok;
      const loop = l.stops.length > 2 && l.stops[0] === l.stops[l.stops.length - 1];
      const n = loop ? l.stops.length - 1 : l.stops.length;
      const [one, many] = VEHICLE_WORD[l.mode];
      const wait = run && run.ok && isFinite(run.headway) ? `<span class="lw" title="One ${one} every ${Math.max(1, Math.round(run.headway))} min">${pixImg('clock', LT, 2)}<b>${Math.max(1, Math.round(run.headway))}</b><small>min</small></span>` : '';
      const col = LINE_COLORS[l.color % LINE_COLORS.length];
      const edit = g.phase === 'build' && !l.locked;
      return `<div class="line-row ${bad ? 'bad' : ''} ${edit && l.vehicles === 1 && !bad ? 'one' : ''}" title="${bad ? 'Line ' + run!.problem : ''}"><div class="sw" style="background:${col}">${pixImg(LINE_ICON[l.mode], '#ffffff', 2)}</div>
        <span class="ld ${loop ? 'loop' : ''}" title="${n} stops${loop ? ', loop' : ''}" style="--c:${col}">${'<i></i>'.repeat(Math.min(n, 6))}</span>
        <span class="lv" title="${l.vehicles} ${l.vehicles === 1 ? one : many}">${edit ? `<button data-v="${l.id}" data-d="-1" title="Remove a ${one}">${pixImg('minus', '#24324a', 2)}</button>` : ''}<b>×${l.vehicles}</b>${edit ? `<button class="add" data-v="${l.id}" data-d="1" title="Add a ${one}: ${fmtMoney(VEHICLE_COST[l.mode])}">${pixImg('plus', '#24324a', 2)}</button>` : ''}</span>
        ${wait}${bad ? `<span class="lp" title="${run!.problem}">${pixImg('warn', '#b63b33', 2)}</span>` : ''}${run?.note ? `<span class="lp" title="${run.note}">${pixImg('info', '#c98a12', 2)}</span>` : ''}
        ${edit ? `<span class="le"><button class="edit ${g.editingLine === l.id ? 'on' : ''}" data-edit="${l.id}" title="Add or remove stops">${pixImg('pencil', '#24324a', 2)}</button><button class="del" data-del="${l.id}" title="Delete line">${pixImg('cross', '#ff7a6e', 2)}</button></span>` : ''}</div>`;
    }).join('') : `<div class="lines-empty" title="Place stops, pick Lines (L), then click a stop at each end"><img src="${toolIcon('line', 2)}"><kbd>L</kbd><span>stop → stop</span></div>`;
    el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => g.setVehicles(+(b as HTMLElement).dataset.v!, +(b as HTMLElement).dataset.d!)));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => g.deleteLine(+(b as HTMLElement).dataset.del!)));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => g.editLine(+(b as HTMLElement).dataset.edit!)));
  }

  refreshClock() {
    const g = this.game;
    if (!g) return;
    const t = g.tod();
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement | null;
    const time = q('#hud-top .time');
    if (time) time.innerHTML = `${fmtTime(t)}<small>PM</small>`;
    const wx = q('#hud-top .wx'), fc = g.def.forecast;
    if (wx && fc) {
      const now = weatherAt(fc, t), next = fc.find(([at, w]) => at > t && w !== now)?.[1];
      wx.innerHTML = wxIcon(now) + (next ? `<span>→</span>${wxIcon(next)}` : '');
    }
    const tf = q('#hud-top .fill.t');
    if (tf) tf.style.width = `${Math.min(100, (t / DEADLINE) * 100)}%`;
    const total = this.workerCount(g.def);
    const home = g.sim ? g.sim.people.filter((p) => p.state === 'home' && !p.fan).length : 0;
    const he = q('#hud-top .home-n');
    if (he && he.textContent !== String(home)) { he.textContent = String(home); bump(he); }
    q('#hud-top .hn')?.classList.toggle('all', home >= total);
    const fans = g.def.fans;
    if (fans) {
      const n = g.sim ? g.sim.people.filter((p) => p.state === 'home' && p.fan).length : 0;
      const fe = q('#hud-top .fan-n');
      if (fe && fe.textContent !== String(n)) { fe.textContent = String(n); bump(fe); }
    }
    const co2 = q('#hud-top .co2'), max = g.def.maxCo2;
    if (co2 && max !== undefined) {
      const off = planOffset(g.plan), v = (g.sim?.co2 ?? 0) - off;
      co2.textContent = short(Math.max(0, Math.round(v))).slice(1);
      const w = co2.parentElement!;
      w.classList.toggle('over', v > max);
      w.title = `CO₂ ${Math.round(Math.max(0, v)).toLocaleString('en-US')} of ${max.toLocaleString('en-US')} kg${off ? ` (after ${off.toLocaleString('en-US')} kg offset)` : ''}`;
    }
  }

  // ------------------------------------------------------------------ modals

  /** The level briefing as a ticket: who, by when and for how much as three big stubs, every other rule as an icon chip (full sentence on hover). */
  briefing(def: LevelDef) {
    const g = this.game!;
    const chips: string[] = [];
    const n = (v: number) => v.toLocaleString('en-US');
    const tip = (t: string) => `data-tip="${t.replace(/"/g, '&quot;')}"`;
    const chip = (icon: string, col: string, value: string, cap: string, t: string, cls = '') => chips.push(`<div class="tc ${cls}" ${tip(t)}>${pixImg(icon, col, 3)}<b>${value}</b><em>${cap}</em></div>`);
    const total = this.workerCount(def), split = g.commuteSplit();
    if (def.bikeShare) chip('bike', '#26a37a', `${Math.round(def.bikeShare * 100)}%`, 'own a bike', 'They ride when a cycleway makes it quicker, but never set out in rain or snow.');
    if (def.tools.includes('dock')) chip('bike', '#26a37a', `${Math.round((def.rentShare ?? 0.4) * 100)}%`, 'hire a bike', `Of the rest, this many hire a bike when a dock near work has one left. Each dock starts with ${DOCK_BIKES}.`);
    if (def.incentives) chip('coin', '#26a37a', fmtMoney(HIRE_COST), 'cheap hire', 'City incentive: twice as many people hire a bike, and the ride feels cheaper. Paid from the budget.');
    if (def.maxTrees !== undefined) chip('leaf', '#26a37a', `≤ ${def.maxTrees}`, 'trees cut', `Protect nature: cut at most ${def.maxTrees} forest trees.`, 'lim');
    if (def.maxCo2 !== undefined) chip('cloud', '#7a5aa6', `≤ ${n(def.maxCo2)}`, 'kg CO₂', 'Cars and buses emit; trains, boats and bikes do not.', 'lim');
    if (def.tools.includes('solar')) chip('leaf', '#26a37a', '−600', 'kg / solar', `A solar farm cancels 600 kg for ${fmtMoney(STOP_COST.solar)}. Offsets do nothing for traffic.`);
    if (def.tools.includes('wind')) chip('leaf', '#26a37a', '−1,200', 'kg / turbine', `A wind turbine cancels 1,200 kg for ${fmtMoney(STOP_COST.wind)}. Turbines stand only on windy ground.`);
    if (!def.forecast && def.weather && def.weather !== 'clear') chip(def.weather === 'fog' ? 'cloud' : def.weather, WX_COL[def.weather], WX_NAME[def.weather], 'all evening', WX_EFFECT[def.weather]);
    const zone: Record<string, [string, string, string]> = { noCars: ['car', '#3b82f6', 'No cars'], noRaised: ['warn', '#7c4dff', 'No raised'], nature: ['leaf', '#14aa96', 'Protected'], noBuild: ['cross', '#e0534a', 'No building'], slow: ['clock', '#d4a017', 'Slow'] };
    const zoneTip: Record<string, string> = { noCars: 'No cars in the blue zone (buses allowed).', noRaised: 'No raised structures in the purple zone.', nature: 'Protected nature in the teal zone: cross it raised.', noBuild: 'Nothing can be built in the red zone.', slow: 'Cars drive at half speed on roads in the yellow zone. Highways are not slowed.' };
    for (const z of def.zones ?? []) {
      if (z.rule === 'closure') chip('warn', '#d36d1c', fmtTime(z.from ?? 0), (z.to ?? 999) < 90 ? `closed to ${fmtTime(z.to!)}` : 'roads close', 'Roads in the orange area close at this time.', 'lim');
      else chip(...zone[z.rule], 'zone', zoneTip[z.rule], 'lim');
    }
    if (def.fans) chip('star', '#8a4fd1', n(def.fans), `fans by ${fmtTime(def.showTime ?? SHOW_TIME)}`, `They leave home for the arena between 5:00 and ${fmtTime(def.fanSpread ?? FAN_SPREAD)}.`);
    for (const e of def.events ?? []) chip('person', '#d36d1c', `+${e.workers}`, `at ${fmtTime(e.at)}`, `${e.workers} more people leave at ${fmtTime(e.at)} PM.`);
    if (def.limits?.stops !== undefined) chip('warn', '#d89a1c', `≤ ${def.limits.stops}`, 'stops', 'The most stops you can place.', 'lim');
    if (def.limits?.lines !== undefined) chip('warn', '#d89a1c', `≤ ${def.limits.lines}`, 'lines', 'The most transit lines you can run.', 'lim');
    if (def.limits?.vehicles !== undefined) chip('warn', '#d89a1c', `≤ ${def.limits.vehicles}`, 'vehicles', 'The most vehicles across all lines.', 'lim');
    for (const [k, v] of Object.entries(def.limits?.tiles ?? {})) chip('warn', '#d89a1c', `≤ ${v}`, `${k} tiles`, `At most ${v} tiles of ${k}.`, 'lim');
    const who = `<div class="tb" ${tip(`${total} workers leave work from 5:00 PM.${split.drive ? ` ${split.drive} ${def.carChoice ? 'drive unless walking or a ride is quicker' : 'always drive'}${def.tools.includes('road') ? ', and their home and office need a road' : ''}.` : ''}${split.walk ? ` ${split.walk} walk or ride.` : ''}`)}">
      <div class="tb-i">${pixImg('person', INK, 3)}</div><b>${n(total)}</b>
      <div class="split">${split.drive ? `<span style="flex:${split.drive};background:#ff8a2a">${pixImg('car', INK, 2)}${n(split.drive)}</span>` : ''}${split.walk ? `<span style="flex:${split.walk};background:#2fbf71">${pixImg('person', INK, 2)}${n(split.walk)}</span>` : ''}</div></div>`;
    const fc = def.forecast;
    const when = `<div class="tb" ${tip(fc ? fc.slice(1).map(([at, w]) => `${WX_NAME[w]} from ${fmtTime(at)} PM. ${WX_EFFECT[w]}`).join(' ') : 'Everyone must be home by 6:30 PM.')}">
      <div class="tb-i">${pixImg('clock', INK, 3)}</div><b>6:30</b>
      ${fc ? `<div class="fc">${[0, 15, 30, 45, 60, 90].map((m) => wxIcon(weatherAt(fc, m), 2)).join('')}</div>` : '<div class="deadline"></div>'}</div>`;
    const money = `<div class="tb" ${tip(`You can spend up to ${fmtMoney(def.budget)}. 3 stars at ${fmtMoney(def.star3)} or less, 2 stars at ${fmtMoney(def.star2)} or less.`)}">
      <div class="tb-i">${pixImg('coin', INK, 3)}</div><b>${short(def.budget)}</b>
      <div class="bud"><i style="left:${(def.star3 / def.budget) * 100}%"></i><i style="left:${(def.star2 / def.budget) * 100}%"></i></div></div>`;
    const news = (def.newThings ?? []).map((t) => `<div class="tnew" ${tip(t)}><span>NEW</span>${t.split(':')[0]}</div>`).join('');
    const tools = TOOL_GROUPS.flatMap((gr) => gr.tools).filter((t) => def.tools.includes(t) && t !== 'erase');
    const raised = def.features?.includes('raised');
    const hasDesign = save.designs[def.id] && (save.designs[def.id].edges.length || save.designs[def.id].stops.length);
    const w = this.modal(`<div class="tk-main">
        <div class="tk-head"><span class="tk-num" style="background:${LINE_HUE[(def.chapter - 1) % LINE_HUE.length]}">${levelNum(def)}</span><h2>${def.name}</h2></div>
        <p class="tk-blurb">${def.blurb}</p>
        ${news ? `<div class="tnews">${news}</div>` : ''}
        <div class="tbig">${who}${when}${money}</div>
        ${chips.length ? `<div class="tchips">${chips.join('')}</div>` : ''}
        <div class="ttools">${tools.map((t) => `<span class="tt" ${tip(`<b>${TOOL_INFO[t].name}</b><br>${TOOL_INFO[t].desc}`)}><img src="${toolIcon(TOOL_INFO[t].icon, 1)}"></span>`).join('')}${raised ? `<span class="tt lim" ${tip('<b>Raised (Q)</b><br>Build roads and rail on a second level, over everything below.')}><img src="${toolIcon('raised', 1)}"></span>` : ''}</div>
        ${def.hints?.length ? '<p class="hint-text hidden"></p>' : ''}
      </div>
      <div class="tk-stub">
        <div class="tk-st"><span>${pixImg('star', INK, 3)}${pixImg('star', INK, 3)}${pixImg('star', INK, 3)}</span><b>≤ ${short(def.star3)}</b></div>
        <button class="rbtn go" data-a="go" title="Let's build">${pixImg('play', INK, 6)}</button>
        <div class="tk-row">
          <button class="rbtn sm" data-a="levels" title="Level select">${pixImg('back', INK, 3)}</button>
          ${def.hints?.length ? `<button class="rbtn sm" data-a="hint" title="Hint">${pixImg('info', INK, 3)}</button>` : ''}
          ${hasDesign ? `<button class="rbtn sm" data-a="reset" title="Start over (clear design)">${pixImg('bin', INK, 3)}</button>` : ''}
        </div>
      </div>`, 'modal ticket');
    w.querySelectorAll<HTMLElement>('[data-tip]').forEach((el) => {
      el.addEventListener('mouseenter', () => { const r = el.getBoundingClientRect(); this.tip(r.left - 18, r.bottom - 6, `<div class="btip">${el.dataset.tip}</div>`); });
      el.addEventListener('mouseleave', () => this.tip(0, 0, null));
    });
    let hint = 0;
    w.querySelector('[data-a=hint]')?.addEventListener('click', () => {
      const p = w.querySelector('.hint-text') as HTMLElement;
      p.classList.remove('hidden');
      p.innerHTML = def.hints!.slice(0, ++hint).join('<br>');
      if (hint >= def.hints!.length) w.querySelector('[data-a=hint]')!.remove();
    });
    this.bindButtons(w);
    w.querySelector('[data-a=go]')!.addEventListener('click', () => { this.tip(0, 0, null); this.closeModal(w); });
    w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker()); });
    w.querySelector('[data-a=reset]')?.addEventListener('click', () => {
      delete save.designs[def.id];
      persist();
      this.closeModal(w);
      this.startLevel(def, false);
    });
  }

  private checking = false;
  async tryStart(): Promise<void> {
    const g = this.game!;
    if (g.phase !== 'build' || this.checking) return;
    const block = g.startBlock();
    if (block) { this.toast(`${block}: drivers live or work there`, 'bad'); sfx('invalid'); return; }
    const cost = g.cost();
    if (cost > g.def.budget) { this.toast('Over budget: remove something first', 'bad'); sfx('invalid'); return; }
    const sim = g.makeSim();
    // the check builds every walk field, so spread it over frames to keep the frame rate up
    const lostPeople: Person[] = [];
    this.checking = true;
    for (let i = 0; i < sim.people.length; ) {
      i = sim.checkReach(i, performance.now() + 10, lostPeople);
      if (i < sim.people.length) await new Promise(requestAnimationFrame);
    }
    this.checking = false;
    if (this.game !== g || g.phase !== 'build') return;
    if (g.cost() !== cost) return this.tryStart();
    const lost = lostPeople.length;
    const problems = sim.lineProblems();
    if (lost || problems.length) {
      const w = this.modal(`<div class="kicker">Before you start</div><h2>Are you sure?</h2>
        ${lost ? `<p>${pixImg('warn', '#e0534a', 3)} <b>${lost}</b> ${lost === 1 ? 'worker has' : 'workers have'} no way home at all with this design.</p>` : ''}
        ${problems.map((p) => `<p>${pixImg('warn', '#e0534a', 3)} A ${p.line.mode} line ${p.problem}.</p>`).join('')}
        <div class="actions"><button class="btn" data-a="back">Keep building</button><button class="btn primary" data-a="go">Start anyway</button></div>`);
      this.bindButtons(w);
      w.querySelector('[data-a=back]')!.addEventListener('click', () => this.closeModal(w));
      w.querySelector('[data-a=go]')!.addEventListener('click', () => { this.closeModal(w); g.start(sim); });
      return;
    }
    g.start(sim);
  }

  private finished(r: RunResult) {
    const def = this.game!.def;
    const firstClear = record(def.id, r.stars, r.cost);
    const starsAfter = totalStars();
    const rankUp = r.success && rank(starsAfter - r.stars) !== rank(starsAfter);
    setTimeout(() => {
      sfx(r.success ? 'win' : 'lose');
      audio.fadeMusicTo(0.25, 0.3);
      setTimeout(() => audio.fadeMusicTo(1, 2), 4500);
      this.showResult(r, firstClear, rankUp, true);
    }, 600);
  }

  private showResult(r: RunResult, firstClear: boolean, rankUp: boolean, first: boolean) {
    const g = this.game!;
    const def = g.def;
    const starsAfter = totalStars();
    const next = nextLevel(def);
    {
      const show = fmtTime(def.showTime ?? SHOW_TIME);
      const goals: [boolean, string, string][] = [
        [r.onTime === r.total, pixImg('house', INK, 3), 'Everyone home by 6:30 PM'],
        ...(r.fans.total ? [[r.fans.onTime === r.fans.total, pixImg('star', '#8a4fd1', 3), `Every fan at the show by ${show} PM`] as [boolean, string, string]] : []),
        ...(def.maxTrees !== undefined ? [[r.trees <= def.maxTrees, `${pixImg('leaf', '#1f8a5c', 3)}<b>${r.trees}/${def.maxTrees}</b>`, `Cut at most ${def.maxTrees} protected trees (${r.trees})`] as [boolean, string, string]] : []),
        ...(def.maxCo2 !== undefined ? [[r.co2 - r.offset <= def.maxCo2, `${pixImg('cloud', '#7a5aa6', 3)}<b>${short(Math.max(0, Math.round(r.co2 - r.offset))).slice(1)}</b>`, `Emissions at most ${fmtCo2(def.maxCo2)} (${fmtCo2(r.co2 - r.offset)}${r.offset ? ` after ${Math.round(r.offset).toLocaleString('en-US')} kg offset` : ''})`] as [boolean, string, string]] : []),
        [r.success && r.cost <= def.star2, `${pixImg('star', '#d89a1c', 2)}${pixImg('star', '#d89a1c', 2)}<b>${short(def.star2)}</b>`, `Spend at most ${fmtMoney(def.star2)}`],
        [r.success && r.cost <= def.star3, `${pixImg('star', '#d89a1c', 2)}${pixImg('star', '#d89a1c', 2)}${pixImg('star', '#d89a1c', 2)}<b>${short(def.star3)}</b>`, `Spend at most ${fmtMoney(def.star3)}`],
      ];
      const modes: [string, number, string, string][] = [['car', r.byMode.car, '#ff8a2a', 'drove'], [this.game!.sim?.runs.length ? this.lineIcon() : 'bus', r.byMode.transit, '#3b82f6', 'took a line'], ['bike', r.byMode.bike, '#14b8a6', 'cycled'], ['person', r.byMode.walk, '#2fbf71', 'walked']];
      const stat = (ic: string, v: string, t: string, cls = '') => `<div class="rs ${cls}" title="${t}">${ic}<b>${v}</b></div>`;
      const w = this.modal(`<div class="rk-head ${r.success ? '' : 'fail'}">
          <div class="rk-stars">${[1, 2, 3].map((i) => `<img class="st ${r.stars >= i ? 'on' : ''}" style="animation-delay:${(i - 1) * 240 + 250}ms" src="${pixIcon('star', r.stars >= i ? '#ffd23f' : '#3a4459', i === 2 ? 11 : 8)}">`).join('')}</div>
          <h2>${r.success ? (r.stars === 3 ? 'Perfect planning!' : 'Everyone made it home!') : r.failReasons[0]}</h2>
          ${rankUp ? `<div class="rk-rank">${pixImg('star', INK, 2)} ${rank(starsAfter)}</div>` : ''}
        </div>
        <div class="rk-body">
          <div class="rstats">
            ${stat(pixImg('house', r.onTime === r.total ? '#1f8a5c' : '#c43c35', 3), `${r.onTime}<small>/${r.total}</small>`, 'Home by 6:30', r.onTime === r.total ? 'good' : 'bad')}
            ${r.fans.total ? stat(pixImg('star', '#8a4fd1', 3), `${r.fans.onTime}<small>/${r.fans.total}</small>`, `At the show by ${show}`, r.fans.onTime === r.fans.total ? 'good' : 'bad') : ''}
            ${stat(pixImg('coin', '#d89a1c', 3), short(r.cost), 'Spent')}
            ${r.fans.total ? '' : stat(pixImg('clock', INK, 3), `${Math.round(r.avgTrip)}<small>min</small>`, 'Average trip')}
          </div>
          <div class="rmodes">${modes.filter(([, n]) => n).map(([ic, n, c, t]) => `<span style="flex:${n};background:${c}" title="${n} ${t}">${pixImg(ic, INK, 2)}${n}</span>`).join('')}</div>
          <div class="rgoals">${goals.map(([ok, ic, t], i) => `<div class="rg ${ok ? 'ok' : 'no'}" title="${t}" style="animation-delay:${900 + i * 70}ms">${ic}<i>${pixImg(ok ? 'check' : 'cross', '#fff6e5', 2)}</i></div>`).join('')}</div>
          ${!r.success && r.failReasons.length > 1 ? `<p class="rk-more">${r.failReasons.slice(1).join('<br>')}</p>` : ''}
          ${!r.success ? (r.causes.length ? whatWentWrong(r, g) : factLine(g.sim ? heatFacts(g.sim, 'traffic')[0] : undefined)) : ''}
          <div class="rk-act">
            <button class="rbtn cream" data-a="levels" title="Levels">${pixImg('grid', INK, 3)}</button>
            <button class="rbtn cream" data-a="edit" title="${r.success ? 'Improve design' : 'Edit design'}">${pixImg('pencil', INK, 3)}</button>
            ${r.success ? `<button class="rbtn cream" data-a="heat" title="Heatmap">${pixImg('fire', INK, 3)}</button>` : `<button class="rbtn go" data-a="heat" title="Show me where">${pixImg('fire', INK, 5)}</button>`}
            ${r.success && next ? `<button class="rbtn go" data-a="next" title="Next level">${pixImg('play', INK, 6)}</button>` : ''}
          </div>
        </div>`, 'modal ticket result');
      w.dataset.sticky = '1';
      this.bindButtons(w);
      if (first && r.success) for (let i = 0; i < r.stars; i++) setTimeout(() => sfx('star', { rate: 1 + i * 0.12 }), 200 + i * 260 + 120);
      if (first && firstClear && next && !save.levels[next.id]) setTimeout(() => sfx('unlock'), 1200);
      w.querySelector('[data-a=heat]')!.addEventListener('click', () => {
        this.closeModal(w);
        this.showHeat(r, r.failReasons.some((f) => f.startsWith('Emissions')) || (r.success && def.maxCo2 !== undefined) ? 'carbon' : 'traffic', () => this.showResult(r, firstClear, rankUp, false));
      });
      const pins = r.causes.slice(0, 2).map((c) => c.at);
      w.querySelector('[data-a=edit]')!.addEventListener('click', () => { this.closeModal(w); g.stopRun(); g.pins = pins; });
      w.querySelectorAll<HTMLElement>('[data-show]').forEach((b) => b.addEventListener('click', () => {
        const at = pins[+b.dataset.show!];
        this.closeModal(w); g.stopRun(); g.pins = pins; g.focus(at.x, at.y);
      }));
      w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker()); });
      w.querySelector('[data-a=next]')?.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.startLevel(next!)); });
    }
  }

  /** The after-run heatmap: layer tabs, the top three facts (click to look), and the way back. */
  private showHeat(r: RunResult, layer: HeatLayer, back: () => void) {
    const g = this.game!;
    g.setHeat(layer);
    this.tip(0, 0, null);
    this.ui.querySelector('#heatui')?.remove();
    const el = document.createElement('div');
    el.id = 'heatui';
    const layers: HeatLayer[] = ['traffic', 'choices', 'carbon', ...(homeMoods(g.sim!).size ? ['people' as const] : [])];
    const facts = g.facts;
    el.innerHTML = `<div class="heat-tabs panel">${layers.map((l) => `<button class="${l === layer ? 'on' : ''}" data-l="${l}">${cap(l)}</button>`).join('')}</div>
      ${layer === 'people' ? this.moodBadge(r) : this.heatBadge(r, layer)}
      <div class="heat-actions"><button class="btn" data-a="back">Back to results</button><button class="btn primary" data-a="edit">Edit design</button></div>`;
    this.ui.appendChild(el);
    this.ui.classList.add('heat-mode');
    this.bindButtons(el);
    el.querySelectorAll<HTMLElement>('[data-l]').forEach((b) => b.addEventListener('click', () => { sfx('click'); this.showHeat(r, b.dataset.l as HeatLayer, back); }));
    const close = () => { el.remove(); this.ui.classList.remove('heat-mode'); };
    el.querySelector('[data-a=back]')!.addEventListener('click', () => { close(); g.setHeat(null); back(); });
    el.querySelector('[data-a=edit]')!.addEventListener('click', () => { const pins = facts.slice(0, 2).map((f) => f.at); close(); g.stopRun(); g.pins = pins; });
  }

  /** Heatmap badge: the layer's one number, in icons. Traffic: people late. Choices: how many went each way. Carbon: CO₂ against the cap. */
  private heatBadge(r: RunResult, layer: Exclude<HeatLayer, 'people'>) {
    if (layer === 'choices') {
      const ways: [string, number, string][] = [['car', r.byMode.car, '#f08a3c'], [this.game!.sim!.runs.length ? this.lineIcon() : 'bus', r.byMode.transit, '#4f8ff0'], ['bike', r.byMode.bike, '#34c778'], ['person', r.byMode.walk, '#34c778']];
      return `<div class="heat-badge panel row">${ways.filter(([, n]) => n).map(([ic, n, col]) => `<div>${pixImg(ic, col, 3)}<b>${n}</b></div>`).join('')}</div>`;
    }
    if (layer === 'carbon') {
      const net = Math.max(0, r.co2 - r.offset), cap = this.game!.def.maxCo2;
      return `<div class="heat-badge panel ${cap && net > cap ? 'over' : ''}">${pixImg('cloud', '#7a5aa6', 3)}<b>${Math.round(net).toLocaleString('en-US')}</b><em>kg${cap ? ` / ${cap.toLocaleString('en-US')}` : ''}</em></div>`;
    }
    const late = r.late + r.stuck;
    return `<div class="heat-badge panel ${late ? 'over' : ''}">${late ? `${pixImg('clock', '#d9473c', 3)}<b>${late}</b><em>late</em>` : pixImg('check', '#26a37a', 6)}</div>`;
  }

  /** People heatmap badge: one big number, how many more drivers the CO₂ cap needs, or else how many nearly switched. */
  private moodBadge(r: RunResult) {
    const g = this.game!, sim = g.sim!, ps = [...homeMoods(sim).values()].flat();
    const near = ps.filter((p) => moodOf(p) === 'near').length, net = r.co2 - r.offset, cap = g.def.maxCo2;
    let need: number | null = null;
    if (cap && net > cap && r.byMode.car) {
      let carKg = 0;
      for (const h of sim.heat.edges.values()) for (const v of h.co2Car) carKg += v;
      need = Math.ceil((net - cap) / (carKg / r.byMode.car));
    }
    return `<div class="heat-badge panel"><b>${need ?? near}</b><span>${pixImg('car', '#24324a', 3)}<i>›</i>${pixImg(this.lineIcon(), '#26a37a', 3)}</span><em>${need !== null ? 'more to pass' : 'nearly switched'}</em></div>`;
  }

  private lineIcon() {
    return this.game!.sim!.runs.some((r) => r.mode === 'train' || r.mode === 'intercity') ? 'train' : 'bus';
  }

  /** Hover card for a home on the People heatmap: car minutes against the line trip, part by part, in icons. */
  private moodTip(cx: number, cy: number) {
    const hit = this.game!.homeAt(cx, cy);
    if (!hit) { this.tip(0, 0, null); return; }
    const av = (f: (p: Person) => number | undefined) => { const v = hit.ps.map(f).filter((x): x is number => x !== undefined); return v.length ? v.reduce((a, c) => a + c, 0) / v.length : undefined; };
    const car = av((p) => p.seen!.carFelt), tr = av((p) => p.seen!.transit), bike = av((p) => p.seen!.bike);
    const keys: (keyof TransitParts)[] = ['toStop', 'wait', 'ride', 'home'];
    const t = Object.fromEntries(keys.map((k) => [k, av((p) => p.seen!.transitParts?.[k]) ?? 0])) as unknown as TransitParts;
    const icon: Record<keyof TransitParts, string> = { toStop: 'person', wait: 'clock', ride: this.lineIcon(), home: 'person' };
    const top = Math.max(car ?? 0, tr ?? 0, bike ?? 0), px = (m: number) => Math.max(34, (m / top) * 280);
    const seg = (ic: string, m: number, bg: string, hot = false) => `<i class="${hot ? 'hot' : ''}" style="width:${px(m)}px;background:${bg}">${pixImg(ic, '#24324a', 2)}${Math.round(m)}</i>`;
    const worst = worstPart(t);
    const rows = [
      car !== undefined ? `<div class="mt-row">${pixImg('car', '#fff', 3)}<div>${seg('clock', car, '#e9dcc6')}</div></div>` : '',
      tr !== undefined ? `<div class="mt-row">${pixImg(this.lineIcon(), '#fff', 3)}<div>${keys.filter((k) => t[k] >= 0.5).map((k) => seg(icon[k], t[k], k === worst ? '#f6b93b' : '#cfd8e6', k === worst)).join('')}</div></div>` : '',
      bike !== undefined ? `<div class="mt-row">${pixImg('bike', '#fff', 3)}<div>${seg('clock', bike, '#bfe6c9')}</div></div>` : '',
    ].join('');
    this.tip(cx, cy, `<div class="mtip">${rows || pixImg('cross', '#fff', 3)}</div>`);
  }

  pauseMenu() {
    const g = this.game;
    if (!g) return;
    const wasPaused = g.paused;
    g.paused = true;
    const w = this.modal(`<div class="kicker">Paused</div><h2>${g.def.name}</h2>
      <div class="menu-buttons" style="margin:20px auto 0">
        <button class="btn primary big" data-a="resume">${pixImg('play', INK, 4)} Resume</button>
        <button class="btn" data-a="restart">${pixImg('bin', INK, 3)} Start over</button>
        <button class="btn" data-a="settings">${pixImg('gear', INK, 3)} Settings</button>
        <button class="btn" data-a="levels">${pixImg('grid', INK, 3)} Career</button>
        <button class="btn" data-a="menu">${pixImg('back', INK, 3)} Main menu</button>
      </div>`);
    this.bindButtons(w);
    const close = () => { this.closeModal(w); g.paused = wasPaused; };
    w.querySelector('[data-a=resume]')!.addEventListener('click', close);
    w.querySelector('[data-a=restart]')!.addEventListener('click', () => { this.closeModal(w); delete save.designs[g.def.id]; persist(); this.startLevel(g.def, false); });
    w.querySelector('[data-a=settings]')!.addEventListener('click', () => this.settings());
    w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker()); });
    w.querySelector('[data-a=menu]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => { this.game = null; this.showMenuBackground(); this.showMenu(); }); });
  }

  settings() {
    const s = save.settings;
    const w = this.modal(`<h2>Settings</h2>
      <div class="setting"><label>${pixImg('speaker', '#24324a', 3)} Music</label><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-k="music"></div>
      <div class="setting"><label>${pixImg('speaker', '#24324a', 3)} Sound effects</label><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-k="sfx"></div>
      <div class="setting"><label>Show frame rate</label><button class="toggle ${s.showFps ? 'on' : ''}" data-t="showFps"></button></div>
      <div class="setting"><label>Fullscreen</label><button class="toggle ${document.fullscreenElement ? 'on' : ''}" data-t="fullscreen"></button></div>
      <div class="setting"><label>Reset all progress</label><button class="btn small bad" data-a="reset">Reset</button></div>
      <div class="keys">${[['Left drag', 'draw'], ['Click, click', 'straight'], ['Right drag', 'erase'], ['Q', 'raised'], ['Wheel', 'zoom'], ['WASD', 'pan'], ['Space', 'start'], ['Ctrl Z', 'undo']].map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('')}</div>
      <div class="actions"><button class="btn primary" data-a="done">Done</button></div>`, 'modal settings');
    this.bindButtons(w);
    w.querySelectorAll('input[type=range]').forEach((inp) => inp.addEventListener('input', () => {
      const k = (inp as HTMLInputElement).dataset.k as 'music' | 'sfx';
      s[k] = +(inp as HTMLInputElement).value;
      audio.settings[k] = s[k];
      audio.applyVolumes();
      persist();
    }));
    w.querySelectorAll('.toggle').forEach((b) => b.addEventListener('click', () => {
      const k = (b as HTMLElement).dataset.t!;
      if (k === 'fullscreen') {
        if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
        b.classList.toggle('on');
        return;
      }
      (s as any)[k] = !(s as any)[k];
      b.classList.toggle('on');
      persist();
      if (k === 'showFps' && this.game) this.buildHud();
    }));
    w.querySelector('[data-a=reset]')!.addEventListener('click', () => {
      const c = this.modal(`<h2>Reset progress?</h2><p>All stars and saved designs will be deleted.</p><div class="actions"><button class="btn" data-a="no">Cancel</button><button class="btn bad" data-a="yes">Reset</button></div>`);
      this.bindButtons(c);
      c.querySelector('[data-a=no]')!.addEventListener('click', () => this.closeModal(c));
      c.querySelector('[data-a=yes]')!.addEventListener('click', () => { save.levels = {}; save.designs = {}; delete save.last; persist(); this.closeModal(c); this.closeModal(w); if (this.screen === 'menu') this.showMenu(); else if (this.screen === 'picker') this.showPicker(); });
    });
    w.querySelector('[data-a=done]')!.addEventListener('click', () => this.closeModal(w));
  }

  credits() {
    const w = this.modal(`<h2>Credits</h2>
      <p>Design, code and pixel art: made for this game.</p>
      <p style="font-size:14px" class="credits-list">Loading credits…</p>
      <div class="actions"><button class="btn primary" data-a="done">Close</button></div>`);
    this.bindButtons(w);
    fetch('audio/CREDITS.md').then((r) => (r.ok ? r.text() : '')).then((t) => {
      const el = w.querySelector('.credits-list')!;
      el.innerHTML = t ? t.split('\n').filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.replace(/^[-*]\s*/, '• ').replace(/</g, '&lt;')).join('<br>') : 'Fonts: Jersey 15 and Nunito (SIL Open Font License).';
    });
    w.querySelector('[data-a=done]')!.addEventListener('click', () => this.closeModal(w));
  }
}

const INK = '#1b2333', LT = '#fff6e5';
const CH_ICON: ToolIcon[] = ['road', 'cycle', 'bus', 'roundabout', 'train', 'ferry', 'plane', 'intercity', 'highway'];
const LINE_HUE = ['#2fbf71', '#14b8a6', '#3b82f6', '#e6b800', '#e5484d', '#06b6d4', '#8b5cf6', '#ff8a2a', '#ec4899'];

/** The split-flap departure-board logo; each letter flips in after the one before. */
function logo() {
  const row = (w: string, cls: string, d0: number) => `<div class="flaps ${cls}">${[...w].map((c, i) => `<div class="flap" style="animation-delay:${d0 + i * 45}ms">${c}</div>`).join('')}</div>`;
  return `<div class="brand">${row('COMMUTER', '', 0)}${row('FEVER', 'hot', 360)}<div class="route"><b></b><i></i><b></b><i></i><b></b><i></i><span>6:30</span></div></div>`;
}

/** A short pop on a number that just changed. */
function bump(el: HTMLElement) {
  el.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,1.5,.4,1)' });
}

function short(v: number) {
  return v >= 1000 ? `$${(v / 1000).toFixed(v % 1000 ? 1 : 0)}k` : `$${v}`;
}
function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}
const PERSON_WORD = (n: number) => `${n} ${n === 1 ? 'person was' : 'people were'} late`;

function causeText(c: LostCause, g: Game): [string, string] {
  const late = c.fans === c.late ? `${c.late} ${c.late === 1 ? 'fan' : 'fans'} missed the show` : c.fans ? `${PERSON_WORD(c.late)}, ${c.fans} of them fans` : PERSON_WORD(c.late), m = `${Math.max(1, Math.round(c.minutes))} min`;
  switch (c.kind) {
    case 'junction': return ['Junction jammed', `${late}. They lost about ${m} in the queue back from this junction.`];
    case 'cross': return ['Walkers crossing held the traffic', `${late}. Cars waited about ${m} for the crowd to cross.`];
    case 'closure': return ['Road closed', `${late}. They were held about ${m} at the closure.`];
    case 'jam': return ['Traffic queued on this road', `${late}. They lost about ${m} in the queue here.`];
    case 'stop': {
      const s = g.plan.stops.get(c.ref!);
      return [`${s ? stopName(g.plan, s) : 'A stop'} could not keep up`, `${late}. They waited about ${m} for a ride.`];
    }
    case 'exit': return ['Cars stuck in the office car park', `${late}. They waited about ${m} to join the busy road outside.`];
    case 'noway': return ['No way home', `${c.late} ${c.late === 1 ? 'person' : 'people'} could not get home at all.`];
    default: return [c.mode === 'car' ? 'The drive was too long' : c.mode === 'transit' ? 'The trip was too long' : c.mode === 'bike' ? 'The bike ride was too long' : 'Too far to walk',
      `${late}. ${c.mode === 'car' ? 'They drove' : c.mode === 'transit' ? 'They took a line' : c.mode === 'bike' ? 'They cycled' : 'They walked'} the whole way and nothing held them up.`];
  }
}

function whatWentWrong(r: RunResult, g: Game) {
  const rows = r.causes.slice(0, 2).map((c, i) => {
    const [t, s] = causeText(c, g);
    return `<div class="cause"><span class="n n${i}">${i + 1}</span><div class="tx"><b>${t}</b><span>${s}</span></div><button class="btn small" data-show="${i}">Show</button></div>`;
  }).join('');
  return `<div class="causes"><h4>What went wrong</h4>${rows}<div class="cause ok"><span class="n">${pixImg('check', '#fff', 2)}</span><div class="tx"><b>${r.fans.total ? 'Everyone else made it' : 'Everyone else got home'}</b><span>${r.fans.total ? `${r.onTime} of ${r.total} workers home and ${r.fans.onTime} of ${r.fans.total} fans at the show on time.` : `${r.onTime} of ${r.total} on time.`}</span></div></div></div>`;
}

function factLine(f: Fact | undefined) {
  return f ? `<p style="font-size:14px"><b>${f.title}.</b> ${f.line}</p>` : '';
}

const WX_COL: Record<Weather, string> = { clear: '#e8a020', rain: '#3b82f6', snow: '#6aa8e0', fog: '#8a96a8' };
const WX_NAME: Record<Weather, string> = { clear: 'Clear', rain: 'Rain', snow: 'Snow', fog: 'Fog' };
const WX_EFFECT: Record<Weather, string> = { clear: 'Everyone speeds up again.', rain: 'Cars and walkers slow down, and walkers open umbrellas.', snow: 'Everything is much slower.', fog: 'Cars slow down.' };

function wxIcon(w: Weather, scale = 2) {
  return pixImg(w === 'clear' ? 'sun' : w === 'fog' ? 'cloud' : w, WX_COL[w], scale);
}

/** Blue hatching on the time bar wherever the forecast says rain or snow. */
function wetBands(fc?: Forecast) {
  if (!fc) return '';
  return fc.map(([at, w], i) => {
    if (w !== 'rain' && w !== 'snow') return '';
    const end = Math.min(DEADLINE, fc[i + 1]?.[0] ?? DEADLINE);
    return `<div class="wet" style="left:${(at / DEADLINE) * 100}%;width:${((end - at) / DEADLINE) * 100}%" title="${WX_NAME[w]} from ${fmtTime(at)} PM"></div>`;
  }).join('');
}
