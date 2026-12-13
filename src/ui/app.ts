import { Renderer } from '../render/renderer';
import { Game, RunResult } from '../game/game';
import { LevelDef, ToolId, applySteps, planFromJSON, VEHICLE_COST, TOOL_GROUPS } from '../game/level';
import { LEVELS, CHAPTERS, levelById, levelNum, nextLevel } from '../game/levels';
import { save, persist, record, totalStars, unlocked, rank, nextRank } from '../game/progress';
import { pixImg, pixIcon, toolIcon, ToolIcon } from './icons';
import { audio, sfx } from '../audio';
import { heatFacts, HeatLayer, Fact, homeMoods, moodOf, worstPart } from '../game/analysis';
import { HEAT_LIVE_LEVEL, HEAT_COL } from '../game/game';
import { fmtTime, fmtMoney, fmtCo2 } from '../util';
import { LINE_COLORS, LineMode, VEHICLE_WORD } from '../sim/plan';
import { DEADLINE, SHOW_TIME, FAN_SPREAD, Person, TransitParts, LostCause, stopName, weatherAt, Weather, Forecast, DOCK_BIKES } from '../sim/sim';
import { STOP_COST, BASE_COST, HIRE_COST, planOffset } from '../sim/build';
import { thumbnail } from './thumb';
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
    const undo = this.ui.querySelector('#side .undo'), go = this.ui.querySelector('#go');
    if (!tb || !undo || !go) return;
    const l = undo.getBoundingClientRect().right + 12, r = go.getBoundingClientRect().left - 12;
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
    const g = this.game ?? this.demo;
    if (g) {
      if (g === this.demo) this.updateDemo(dt);
      g.update(dt);
      g.render();
    }
    if (this.fpsEl) this.fpsEl.textContent = `${Math.round(this.fps)} fps`;
    this.updateAudio();
    requestAnimationFrame((tt) => this.loop(tt));
  }

  private updateDemo(dt: number) {
    const d = this.demo!;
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
    t.className = 'panel toast';
    if (kind === 'bad') t.style.color = 'var(--bad-d)';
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
      const def = levelById(30)!;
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
    el.innerHTML = `
      <div class="logo">Commuter <span>Fever</span></div>
      <div class="tagline">Get everyone home by 6:30.</div>
      <div class="menu-buttons">
        <button class="btn primary big" data-a="play">${pixImg('play', '#24324a', 4)} Play</button>
        <button class="btn big" data-a="settings">${pixImg('gear', '#24324a', 3)} Settings</button>
        <button class="btn big" data-a="credits">${pixImg('info', '#24324a', 3)} Credits</button>
        ${window.desktop ? `<button class="btn big" data-a="quit">${pixImg('back', '#24324a', 3)} Quit</button>` : ''}
      </div>
      <div class="menu-foot">${rank()} · ${totalStars()} ${pixImg('star', '#f6b93b', 2)}</div>`;
    this.ui.appendChild(el);
    this.bindButtons(el);
    el.querySelector('[data-a=play]')!.addEventListener('click', () => this.fade(() => this.showPicker()));
    el.querySelector('[data-a=settings]')!.addEventListener('click', () => this.settings());
    el.querySelector('[data-a=credits]')!.addEventListener('click', () => this.credits());
    el.querySelector('[data-a=quit]')?.addEventListener('click', () => window.desktop!.quit());
  }

  // ------------------------------------------------------------------ picker

  showPicker(chapter?: number) {
    this.screen = 'picker';
    if (this.game) { this.game = null; this.showMenuBackground(); }
    this.ui.innerHTML = '';
    this.ui.classList.remove('heat-mode');
    const firstOpen = LEVELS.filter((l) => unlocked(l.id) && !save.levels[l.id]?.done)[0];
    if (chapter) this.pickerChapter = chapter;
    else if (firstOpen) this.pickerChapter = firstOpen.chapter;
    const el = document.createElement('div');
    el.className = 'screen';
    const stars = totalStars();
    const nr = nextRank(stars);
    el.innerHTML = `<div class="panel picker">
      <div class="picker-head">
        <button class="btn small" data-a="back">${pixImg('back', '#24324a', 3)}</button>
        <h2>Choose a city</h2>
        <div class="career">${rank(stars)} <span style="opacity:.6">·</span> ${stars} ${pixImg('star', '#f6b93b', 2)}${nr ? `<span style="font-size:13px;opacity:.7">&nbsp;${nr.at - stars} to ${nr.name}</span>` : ''}</div>
      </div>
      <div class="chapters">${CHAPTERS.map((c) => {
        const ls = LEVELS.filter((l) => l.chapter === c.id);
        const open = ls.some((l) => unlocked(l.id));
        const got = ls.reduce((s, l) => s + (save.levels[l.id]?.stars ?? 0), 0);
        return `<button class="chapter-tab ${c.id === this.pickerChapter ? 'on' : ''} ${open ? '' : 'locked'}" data-ch="${c.id}"><b>${open ? c.id : pixImg('lock', 'currentColor', 2)}</b><span>${c.name}</span><small>${pixImg('star', open ? '#f6b93b' : 'currentColor', 1)} ${got}/${ls.length * 3}</small></button>`;
      }).join('')}</div>
      <p class="chapter-desc">${CHAPTERS[this.pickerChapter - 1].desc}</p>
      <div class="levels"></div>
    </div>`;
    this.ui.appendChild(el);
    const grid = el.querySelector('.levels')!;
    for (const l of LEVELS.filter((x) => x.chapter === this.pickerChapter)) {
      const open = unlocked(l.id);
      const p = save.levels[l.id];
      const b = document.createElement('button');
      b.className = `lvl ${open ? '' : 'locked'}`;
      const isNew = open && !p?.done;
      b.innerHTML = `<div class="thumb"><span class="n">${levelNum(l)}</span>${isNew ? '<span class="badge">NEW</span>' : ''}${open ? '' : `<div class="lockico">${pixImg('lock', '#fff', 5)}</div>`}</div>
        <div class="t">${l.name}</div>
        <div class="s">${[1, 2, 3].map((i) => `<img class="pix ${p && p.stars >= i ? '' : 'off'}" src="${pixIcon('star', '#f6b93b', 3)}">`).join('')}</div>`;
      const th = b.querySelector('.thumb') as HTMLElement;
      requestAnimationFrame(() => { th.style.backgroundImage = `url(${thumbnail(l)})`; });
      if (open) b.addEventListener('click', () => { sfx('click'); this.fade(() => this.startLevel(l)); });
      else b.addEventListener('click', () => { sfx('invalid'); this.toast('Clear an earlier level to unlock this one'); });
      b.addEventListener('mouseenter', () => sfx('hover'));
      grid.appendChild(b);
    }
    this.bindButtons(el.querySelector('.picker-head') as HTMLElement);
    el.querySelector('[data-a=back]')!.addEventListener('click', () => this.fade(() => this.showMenu()));
    el.querySelectorAll('.chapter-tab').forEach((t) => t.addEventListener('click', () => {
      const ch = +(t as HTMLElement).dataset.ch!;
      if (t.classList.contains('locked')) { sfx('invalid'); this.toast('Clear earlier levels to open this chapter'); return; }
      sfx('click');
      this.showPicker(ch);
    }));
  }

  private showMenuBackground() {
    if (this.demo) { this.r.setWorld(this.demo.world); this.r.networkChanged(); }
  }

  // ------------------------------------------------------------------ level

  startLevel(def: LevelDef, keepDesign = true) {
    this.screen = 'game';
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
    ui.innerHTML = `
      <div id="hud-top">
        <div class="panel chip level-chip"><div class="lv-num">Level ${levelNum(def)} · ${CHAPTERS[def.chapter - 1].name}</div><div class="lv-name">${def.name}</div><div class="lv-goal">Get ${this.workerCount(def)} workers home by 6:30 PM${def.fans ? `<br>Get ${def.fans} fans to the show by ${fmtTime(def.showTime ?? SHOW_TIME)} PM` : ''}</div><div class="lv-join hidden"></div></div>
        <div class="spacer"></div>
        <div class="panel chip clock"><div class="row"><div class="time"></div>${def.forecast ? '<div class="wx"></div>' : ''}<div class="counts"><div class="home"></div>${def.fans ? '<div class="fan"></div>' : ''}</div></div><div class="bar"><div class="fill t"></div>${wetBands(def.forecast)}${def.fans && (def.showTime ?? SHOW_TIME) < DEADLINE ? `<div class="mark show" style="left:${((def.showTime ?? SHOW_TIME) / DEADLINE) * 100}%" title="The show starts at ${fmtTime(def.showTime ?? SHOW_TIME)}"></div>` : ''}</div><div class="bar"><div class="fill home h"></div></div>${def.fans ? '<div class="bar"><div class="fill fan f"></div></div>' : ''}</div>
        <div class="panel chip budget"><div class="row"><div class="spent"></div><div class="of">of ${fmtMoney(def.budget)}</div></div>
          <div class="bar"><div class="fill b"></div><div class="mark" style="left:${(def.star3 / def.budget) * 100}%"></div><div class="mark" style="left:${(def.star2 / def.budget) * 100}%"></div></div>
          <div class="stars"><span>${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)} ≤ ${short(def.star3)}</span><span>${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)} ≤ ${short(def.star2)}</span></div>
          <div class="extra"></div></div>
        <button class="btn icon-btn" data-a="menu" title="Menu (Esc)">${pixImg('gear', '#24324a', 4)}</button>
      </div>
      <div id="side">${def.incentives ? '<div class="panel incent"></div>' : ''}<div class="panel lines hidden"></div><div class="panel undo"><button data-a="undo" title="Undo (Ctrl+Z)">${pixImg('undo', '#24324a', 3)}</button><button data-a="redo" title="Redo (Ctrl+Y)">${pixImg('redo', '#24324a', 3)}</button><button data-a="clear" title="Clear design (undo brings it back)">${pixImg('bin', '#24324a', 3)}</button><button data-a="info" title="Level briefing">${pixImg('info', '#24324a', 3)}</button></div></div>
      <div id="toolbar"></div>
      <div id="go"></div>
      ${save.settings.showFps ? '<div id="fps" style="position:fixed;left:8px;top:110px;color:#fff;font-weight:800;text-shadow:0 1px 2px #000"></div>' : ''}`;
    this.fpsEl = ui.querySelector('#fps');
    ui.querySelector('[data-a=menu]')!.addEventListener('click', () => this.pauseMenu());
    ui.querySelector('[data-a=undo]')!.addEventListener('click', () => g.undo());
    ui.querySelector('[data-a=redo]')!.addEventListener('click', () => g.redo());
    ui.querySelector('[data-a=clear]')!.addEventListener('click', () => g.clear());
    ui.querySelector('[data-a=info]')!.addEventListener('click', () => this.briefing(def));
    this.bindButtons(ui.querySelector('#hud-top') as HTMLElement);
    this.refreshHud();
  }

  private workerCount(def: LevelDef) {
    return def.buildings.reduce((s, b) => s + (b[0] === 'office' || b[0] === 'tower' ? b[5] : 0), 0) + (def.events ?? []).reduce((s, e) => s + e.workers, 0);
  }

  refreshHud() {
    const g = this.game;
    if (!g) return;
    this.refreshClock();
    const def = g.def;
    const cost = g.cost();
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement | null;
    const spent = q('.budget .spent');
    if (spent) spent.textContent = fmtMoney(cost);
    const bf = q('.budget .fill.b');
    if (bf) { bf.style.width = `${Math.min(100, (cost / def.budget) * 100)}%`; bf.classList.toggle('over', cost > def.budget); }
    const join = q('.level-chip .lv-join'), js = g.joinStats();
    if (join) {
      join.classList.toggle('hidden', !js);
      if (js) join.innerHTML = `<span class="pin">${pixImg('car', '#24324a', 2)}</span><span><b>${js.n}/${js.m}</b> on a road</span>`;
    }
    const extra = q('.budget .extra');
    if (extra) {
      const parts: string[] = [];
      if (def.maxTrees !== undefined) parts.push(`${pixImg('leaf', '#26a37a', 2)} Trees cut ${g.treesCut()}/${def.maxTrees}`);
      if (def.maxCo2 !== undefined) parts.push(`${pixImg('leaf', '#26a37a', 2)} <span class="co2"></span>`);
      if (def.limits?.stops !== undefined) parts.push(`Stops ${g.stopsUsed()}/${def.limits.stops}`);
      if (def.limits?.vehicles !== undefined) parts.push(`Vehicles ${g.vehiclesUsed()}/${def.limits.vehicles}`);
      if (def.limits?.lines !== undefined) parts.push(`Lines ${g.plan.lines.size}/${def.limits.lines}`);
      for (const [k, v] of Object.entries(def.limits?.tiles ?? {})) parts.push(`${cap(k)} ${g.tilesUsed(k as any).toFixed(0)}/${v} tiles`);
      extra.innerHTML = parts.map((p) => `<div style="font-size:12px;font-weight:800;color:var(--ink-soft);display:flex;gap:4px;align-items:center">${p}</div>`).join('');
    }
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
    if (g.phase !== 'build') { tb.innerHTML = ''; return; }
    const tools = TOOL_GROUPS.flatMap((gr) => gr.tools).filter((t) => g.def.tools.includes(t));
    const keyOf = new Map<ToolId, string>();
    let num = 0;
    for (const t of tools) keyOf.set(t, TOOL_INFO[t].key || String(++num));
    const price = (t: ToolId) => {
      const p = STOP_COST[t as keyof typeof STOP_COST] ?? BASE_COST[t as keyof typeof BASE_COST];
      return p ? `${fmtMoney(p)}${BASE_COST[t as keyof typeof BASE_COST] ? ' a tile' : ''}` : '';
    };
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
      return `<div class="cat-wrap">${list}<button class="tool cat ${ts.includes(g.tool) ? 'active' : ''} ${open ? 'open' : ''}" data-cat="${gr.label}" ${ts.length === 1 ? `data-t="${ts[0]}"` : ''}>${ts.length > 1 ? '<span class="more">▲</span>' : `<span class="key">${keyOf.get(ts[0])}</span>`}<img src="${toolIcon(TOOL_INFO[shown].icon, 2)}"><span class="name">${label === 'Clean power' ? 'Power' : label}</span><span class="cbar" style="background:${gr.col}"></span></button></div>`;
    }).join('');
    const rest = (['line', 'erase'] as ToolId[]).filter((t) => tools.includes(t)).map(plain).join('');
    const html = `<div class="panel tools cats">${cats}</div>${rest ? `<div class="panel tools">${rest}</div>` : ''}`;
    const raised = g.def.features?.includes('raised');
    tb.innerHTML = `${raised ? `<div class="panel level-toggle"><button class="${g.raised ? '' : 'on'}" data-l="0">Ground</button><button class="${g.raised ? 'on' : ''}" data-l="1">Raised</button><div class="hint">Q to switch</div></div>` : ''}${html}`;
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
    if (!go) return;
    if (g.phase === 'build') {
      const block = g.startBlock();
      go.innerHTML = `${block ? `<div class="go-block">${block}</div>` : ''}<button class="btn primary big ${block ? 'off' : ''}" data-a="start">${pixImg('play', block ? 'rgba(36,50,74,.42)' : '#24324a', 4)} Start rush hour</button>`;
      go.querySelector('[data-a=start]')!.addEventListener('click', () => this.tryStart());
    } else if (g.phase === 'run') {
      const sp = g.paused ? 0 : g.speed;
      go.innerHTML = `<div class="panel speed">
        <button class="${sp === 0 ? 'on' : ''}" data-s="0" title="Pause (Space)">${pixImg('pause', sp === 0 ? '#fff' : '#24324a', 3)}</button>
        <button class="${sp === 1 ? 'on' : ''}" data-s="1" title="Normal speed">${pixImg('play', sp === 1 ? '#fff' : '#24324a', 3)}</button>
        <button class="${sp === 3 ? 'on' : ''}" data-s="3" title="Fast">${pixImg('ff', sp === 3 ? '#fff' : '#24324a', 3)}</button>
        <button class="${sp === 8 ? 'on' : ''}" data-s="8" title="Fastest">${pixImg('fff', sp === 8 ? '#fff' : '#24324a', 3)}</button></div>
        ${levelNum(g.def) >= levelNum(levelById(HEAT_LIVE_LEVEL)!) ? `<button class="btn heat-live ${g.heatLive ? 'on' : ''}" data-a="heat" title="Show where traffic builds up (H)"><span class="sw">${HEAT_COL.map((c) => `<i style="background:${c}"></i>`).join('')}</span> Heat (H)</button>` : ''}
        <button class="btn" data-a="stop">${pixImg('stop', '#24324a', 2)} Back to building</button>`;
      go.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
        const s = +(b as HTMLElement).dataset.s!;
        if (s === 0) g.paused = true; else { g.paused = false; g.speed = s; }
        sfx('click');
        this.renderGo();
      }));
      go.querySelector('[data-a=stop]')!.addEventListener('click', () => { sfx('click'); g.stopRun(); });
      go.querySelector('[data-a=heat]')?.addEventListener('click', () => { sfx('toggle'); g.heatLive = !g.heatLive; this.renderGo(); });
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
      const wait = run && run.ok && isFinite(run.headway) ? `<span class="lw" title="One ${one} every ${Math.max(1, Math.round(run.headway))} min">${pixImg('clock', '#5b6b84', 2)}<b>${Math.max(1, Math.round(run.headway))}</b><small>min</small></span>` : '';
      const col = LINE_COLORS[l.color % LINE_COLORS.length];
      const edit = g.phase === 'build' && !l.locked;
      return `<div class="line-row ${bad ? 'bad' : ''} ${edit && l.vehicles === 1 && !bad ? 'one' : ''}" title="${bad ? 'Line ' + run!.problem : ''}"><div class="sw" style="background:${col}">${pixImg(LINE_ICON[l.mode], '#ffffff', 2)}</div>
        <span class="ld ${loop ? 'loop' : ''}" title="${n} stops${loop ? ', loop' : ''}" style="--c:${col}">${'<i></i>'.repeat(Math.min(n, 6))}</span>
        <span class="lv" title="${l.vehicles} ${l.vehicles === 1 ? one : many}">${edit ? `<button data-v="${l.id}" data-d="-1" title="Remove a ${one}">${pixImg('minus', '#24324a', 2)}</button>` : ''}<b>×${l.vehicles}</b>${edit ? `<button class="add" data-v="${l.id}" data-d="1" title="Add a ${one}: ${fmtMoney(VEHICLE_COST[l.mode])}">${pixImg('plus', '#24324a', 2)}</button>` : ''}</span>
        ${wait}${bad ? `<span class="lp" title="${run!.problem}">${pixImg('warn', '#b63b33', 2)}</span>` : ''}${run?.note ? `<span class="lp" title="${run.note}">${pixImg('info', '#c98a12', 2)}</span>` : ''}
        ${edit ? `<span class="le"><button class="edit ${g.editingLine === l.id ? 'on' : ''}" data-edit="${l.id}" title="Add or remove stops">${pixImg('pencil', '#24324a', 2)}</button><button class="del" data-del="${l.id}" title="Delete line">${pixImg('cross', '#b63b33', 2)}</button></span>` : ''}</div>`;
    }).join('') : `<div class="lines-empty"><img src="${toolIcon('line', 2)}"><span>No lines yet. Place stops, pick <b>Lines (L)</b>, then click a stop at each end.</span></div>`;
    el.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => g.setVehicles(+(b as HTMLElement).dataset.v!, +(b as HTMLElement).dataset.d!)));
    el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => g.deleteLine(+(b as HTMLElement).dataset.del!)));
    el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => g.editLine(+(b as HTMLElement).dataset.edit!)));
  }

  refreshClock() {
    const g = this.game;
    if (!g) return;
    const t = g.tod();
    const q = (s: string) => this.ui.querySelector(s) as HTMLElement | null;
    const time = q('.clock .time');
    if (time) time.innerHTML = `${fmtTime(t)}<span class="ampm">PM</span>`;
    const wx = q('.clock .wx'), fc = g.def.forecast;
    if (wx && fc) {
      const now = weatherAt(fc, t), next = fc.find(([at, w]) => at > t && w !== now)?.[1];
      wx.innerHTML = wxIcon(now) + (next ? `<span>→</span>${wxIcon(next)}` : '');
    }
    const tf = q('.clock .fill.t');
    if (tf) tf.style.width = `${Math.min(100, (t / DEADLINE) * 100)}%`;
    const total = this.workerCount(g.def);
    const home = g.sim ? g.sim.people.filter((p) => p.state === 'home' && !p.fan).length : 0;
    const he = q('.clock .home');
    if (he) he.innerHTML = `${pixImg('person', '#24324a', 3)} ${home}/${total}`;
    const hf = q('.clock .fill.h');
    if (hf) hf.style.width = `${(home / Math.max(1, total)) * 100}%`;
    const fans = g.def.fans;
    if (fans) {
      const n = g.sim ? g.sim.people.filter((p) => p.state === 'home' && p.fan).length : 0;
      const fe = q('.clock .fan'), ff = q('.clock .fill.f');
      if (fe) fe.innerHTML = `${pixImg('star', '#8a4fd1', 2)} ${n}/${fans}`;
      if (ff) ff.style.width = `${(n / fans) * 100}%`;
    }
    const co2 = q('.budget .co2'), max = g.def.maxCo2;
    if (co2 && max !== undefined) {
      const off = planOffset(g.plan), v = (g.sim?.co2 ?? 0) - off;
      co2.textContent = `CO₂ ${Math.round(Math.max(0, v)).toLocaleString('en-US')}/${max.toLocaleString('en-US')} kg${off ? ` (−${off.toLocaleString('en-US')} offset)` : ''}`;
      co2.style.color = v > max ? 'var(--bad-d)' : '';
    }
  }

  // ------------------------------------------------------------------ modals

  /** The level briefing: every rule and limit as an icon tile (value + a word or two), the full sentence on hover. */
  briefing(def: LevelDef) {
    const g = this.game!;
    const tiles: string[] = [];
    const n = (v: number) => v.toLocaleString('en-US');
    const tile = (icon: string, col: string, value: string, cap: string, tip: string, cls = '') => tiles.push(`<div class="bt ${cls}" data-tip="${tip.replace(/"/g, '&quot;')}">${pixImg(icon, col, 3)}<b>${value}</b><em>${cap}</em></div>`);
    tile('person', '#24324a', n(this.workerCount(def)), 'home by 6:30', `${this.workerCount(def)} workers leave work from 5:00 PM and must be home by 6:30 PM.`);
    const split = g.commuteSplit();
    if (split.drive) tile('car', '#d36d1c', n(split.drive), def.carChoice ? 'drive · can switch' : 'always drive', `${def.carChoice ? 'They take the car unless walking or a ride is quicker.' : 'They always take the car.'}${def.tools.includes('road') ? ' Their home and office need a road on any side.' : ''}`);
    if (split.walk) tile('person', '#1f7a5c', n(split.walk), 'walk or ride', 'On foot, or by bus, train or boat when it is quicker.');
    if (def.bikeShare) tile('bike', '#26a37a', `${Math.round(def.bikeShare * 100)}%`, 'own a bike', 'They ride when a cycleway makes it quicker, but never set out in rain or snow.');
    if (def.tools.includes('dock')) tile('bike', '#26a37a', `${Math.round((def.rentShare ?? 0.4) * 100)}%`, 'hire a bike', `Of the rest, this many hire a bike when a dock near work has one left. Each dock starts with ${DOCK_BIKES}.`);
    if (def.incentives) tile('coin', '#26a37a', fmtMoney(HIRE_COST), 'cheap hire', 'City incentive: twice as many people hire a bike, and the ride feels cheaper. Paid from the budget.');
    tile('coin', '#d89a1c', fmtMoney(def.budget), 'budget', `You can spend up to ${fmtMoney(def.budget)}.`);
    tile('star', '#f2b01e', fmtMoney(def.star3), '3 stars', `3 stars at ${fmtMoney(def.star3)} or less, 2 stars at ${fmtMoney(def.star2)} or less.`);
    if (def.maxTrees !== undefined) tile('leaf', '#26a37a', `≤ ${def.maxTrees}`, 'trees cut', `Protect nature: cut at most ${def.maxTrees} forest trees.`, 'lim');
    if (def.maxCo2 !== undefined) tile('cloud', '#7a5aa6', `≤ ${n(def.maxCo2)}`, 'kg CO₂', 'Cars and buses emit; trains, boats and bikes do not.', 'lim');
    if (def.tools.includes('solar')) tile('leaf', '#26a37a', '−600', 'kg per solar', `A solar farm cancels 600 kg for ${fmtMoney(STOP_COST.solar)}. Offsets do nothing for traffic.`);
    if (def.tools.includes('wind')) tile('leaf', '#26a37a', '−1,200', 'kg per turbine', `A wind turbine cancels 1,200 kg for ${fmtMoney(STOP_COST.wind)}. Turbines stand only on windy ground.`);
    if (!def.forecast && def.weather && def.weather !== 'clear') tile(def.weather === 'fog' ? 'cloud' : def.weather, WX_COL[def.weather], WX_NAME[def.weather], 'all evening', WX_EFFECT[def.weather]);
    const zone: Record<string, [string, string, string]> = { noCars: ['car', '#3b82f6', 'No cars'], noRaised: ['warn', '#7c4dff', 'No raised'], nature: ['leaf', '#14aa96', 'Protected'], noBuild: ['cross', '#e0534a', 'No building'], slow: ['clock', '#d4a017', 'Slow'] };
    const zoneTip: Record<string, string> = { noCars: 'No cars in the blue zone (buses allowed).', noRaised: 'No raised structures in the purple zone.', nature: 'Protected nature in the teal zone: cross it raised.', noBuild: 'Nothing can be built in the red zone.', slow: 'Cars drive at half speed on roads in the yellow zone. Highways are not slowed.' };
    for (const z of def.zones ?? []) {
      if (z.rule === 'closure') tile('warn', '#d36d1c', fmtTime(z.from ?? 0), (z.to ?? 999) < 90 ? `closed to ${fmtTime(z.to!)}` : 'roads close', 'Roads in the orange area close at this time.', 'lim');
      else tile(...zone[z.rule], 'zone', zoneTip[z.rule], 'lim');
    }
    if (def.fans) tile('star', '#8a4fd1', n(def.fans), `fans by ${fmtTime(def.showTime ?? SHOW_TIME)}`, `They leave home for the arena between 5:00 and ${fmtTime(def.fanSpread ?? FAN_SPREAD)}.`);
    for (const e of def.events ?? []) tile('person', '#d36d1c', `+${e.workers}`, `at ${fmtTime(e.at)}`, `${e.workers} more people leave at ${fmtTime(e.at)} PM.`);
    if (def.limits?.stops !== undefined) tile('warn', '#d89a1c', `≤ ${def.limits.stops}`, 'stops', 'The most stops you can place.', 'lim');
    if (def.limits?.lines !== undefined) tile('warn', '#d89a1c', `≤ ${def.limits.lines}`, 'lines', 'The most transit lines you can run.', 'lim');
    if (def.limits?.vehicles !== undefined) tile('warn', '#d89a1c', `≤ ${def.limits.vehicles}`, 'vehicles', 'The most vehicles across all lines.', 'lim');
    for (const [k, v] of Object.entries(def.limits?.tiles ?? {})) tile('warn', '#d89a1c', `≤ ${v}`, `${k} tiles`, `At most ${v} tiles of ${k}.`, 'lim');
    const forecast = def.forecast ? `<div class="fc-strip" data-tip="${def.forecast.slice(1).map(([at, w]) => `${WX_NAME[w]} from ${fmtTime(at)} PM. ${WX_EFFECT[w]}`).join(' ')}">${[0, 15, 30, 45, 60, 90].map((m) => `<div>${wxIcon(weatherAt(def.forecast!, m), 3)}<span>${fmtTime(m)}</span></div>`).join('')}</div>` : '';
    const news = (def.newThings ?? []).map((t) => `<div class="bnew" data-tip="${t.replace(/"/g, '&quot;')}">${pixImg('star', '#f28c38', 3)}<b>${t.split(':')[0]}</b><span class="tag">NEW</span></div>`).join('');
    const tools = TOOL_GROUPS.flatMap((gr) => gr.tools).filter((t) => def.tools.includes(t) && t !== 'erase');
    const feats = (def.features ?? []).map(() => 'Raised (Q)');
    const w = this.modal(`<div class="kicker">Level ${levelNum(def)} · ${CHAPTERS[def.chapter - 1].name}</div><h2>${def.name}</h2><p>${def.blurb}</p>
      ${news ? `<div class="bnews">${news}</div>` : ''}
      <div class="btiles">${tiles.join('')}</div>${forecast}
      <div class="tools-row">${tools.map((t) => `<div class="t"><img src="${toolIcon(TOOL_INFO[t].icon, 1)}">${TOOL_INFO[t].name}</div>`).join('')}${feats.map((f) => `<div class="t lim">${f}</div>`).join('')}</div>
      ${def.hints?.length ? `<button class="hint-btn" data-a="hint">${pixImg('info', '#24324a', 2)} Hint</button><p class="hint-text hidden"></p>` : ''}
      <div class="actions"><button class="btn" data-a="levels">Level select</button>${save.designs[def.id] && (save.designs[def.id].edges.length || save.designs[def.id].stops.length) ? '<button class="btn" data-a="reset">Start over</button>' : ''}<button class="btn primary" data-a="go">Let's build ${pixImg('play', '#24324a', 3)}</button></div>`);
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
    w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker(def.chapter)); });
    w.querySelector('[data-a=reset]')?.addEventListener('click', () => {
      delete save.designs[def.id];
      persist();
      this.closeModal(w);
      this.startLevel(def, false);
    });
    void g;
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
      const starImg = pixIcon('star', '#f6b93b', 8);
      const goals = [
        { ok: r.onTime === r.total, t: 'Everyone home by 6:30 PM' },
        ...(r.fans.total ? [{ ok: r.fans.onTime === r.fans.total, t: `Every fan at the show by ${fmtTime(def.showTime ?? SHOW_TIME)} PM` }] : []),
        ...(def.maxTrees !== undefined ? [{ ok: r.trees <= def.maxTrees, t: `Cut at most ${def.maxTrees} protected trees (${r.trees})` }] : []),
        ...(def.maxCo2 !== undefined ? [{ ok: r.co2 - r.offset <= def.maxCo2, t: `Emissions at most ${fmtCo2(def.maxCo2)} (${fmtCo2(r.co2 - r.offset)}${r.offset ? ` after ${Math.round(r.offset).toLocaleString('en-US')} kg offset` : ''})` }] : []),
        { ok: r.success && r.cost <= def.star2, t: `Spend at most ${fmtMoney(def.star2)}` },
        { ok: r.success && r.cost <= def.star3, t: `Spend at most ${fmtMoney(def.star3)}` },
      ];
      const w = this.modal(`<div class="kicker">${r.success ? 'Rush hour over' : 'Not quite'}</div>
        <h2>${r.success ? (r.stars === 3 ? 'Perfect planning!' : 'Everyone made it home!') : r.failReasons[0]}</h2>
        <div class="result-stars">${[1, 2, 3].map((i) => `<img class="st ${r.stars >= i ? 'on' : ''}" style="animation-delay:${(i - 1) * 260 + 200}ms" src="${starImg}">`).join('')}</div>
        <div class="stats">
          <div class="stat ${r.onTime === r.total ? 'good' : 'bad'}"><div class="v">${r.onTime}/${r.total}</div><div class="l">${r.fans.total ? 'Home by 6:30' : 'On time'}</div></div>
          ${r.fans.total ? `<div class="stat ${r.fans.onTime === r.fans.total ? 'good' : 'bad'}"><div class="v">${r.fans.onTime}/${r.fans.total}</div><div class="l">At the show by ${fmtTime(def.showTime ?? SHOW_TIME)}</div></div>` : ''}
          <div class="stat"><div class="v">${fmtMoney(r.cost)}</div><div class="l">Spent</div></div>
          ${r.fans.total ? '' : `<div class="stat"><div class="v">${Math.round(r.avgTrip)} min</div><div class="l">Avg trip</div></div>`}
        </div>
        <div style="display:flex;gap:14px;justify-content:center;align-items:center;margin-top:10px;font-weight:800;font-size:13px;color:var(--ink-soft)">
          <span>${pixImg('person', '#5b6b84', 2)} walked ${r.byMode.walk}</span><span>${pixImg('car', '#5b6b84', 2)} drove ${r.byMode.car}</span><span>${pixImg('coin', '#5b6b84', 2)} transit ${r.byMode.transit}</span>${r.byMode.bike ? `<span>${pixImg('bike', '#5b6b84', 2)} cycled ${r.byMode.bike}</span>` : ''}${r.success ? `<button class="btn small heat-btn" data-a="heat">${pixImg('fire', '#24324a', 2)} Heatmap</button>` : ''}</div>
        <div class="goals">${goals.map((x) => `<div class="goal ${x.ok ? 'ok' : 'no'}">${pixImg(x.ok ? 'check' : 'cross', x.ok ? '#1b7f5e' : '#5b6b84', 3)} ${x.t}</div>`).join('')}</div>
        ${!r.success && r.failReasons.length > 1 ? `<p style="font-size:14px">${r.failReasons.slice(1).join('<br>')}</p>` : ''}
        ${!r.success ? (r.causes.length ? whatWentWrong(r, g) : factLine(g.sim ? heatFacts(g.sim, 'traffic')[0] : undefined)) : ''}
        ${rankUp ? `<p style="text-align:center;font-family:Pix;font-size:20px;color:var(--accent-d)">Promoted to ${rank(starsAfter)}!</p>` : ''}
        <div class="actions"><button class="btn" data-a="levels">Levels</button><button class="btn" data-a="edit">${r.success ? 'Improve design' : 'Edit design'}</button>${r.success ? '' : `<button class="btn primary" data-a="heat">${pixImg('fire', '#24324a', 2)} Show me where</button>`}${r.success && next ? `<button class="btn primary" data-a="next">Next level ${pixImg('play', '#24324a', 3)}</button>` : ''}</div>`);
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
      w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker(def.chapter)); });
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
        <button class="btn primary" data-a="resume">${pixImg('play', '#24324a', 3)} Resume</button>
        <button class="btn" data-a="restart">Restart level (clear design)</button>
        <button class="btn" data-a="settings">${pixImg('gear', '#24324a', 3)} Settings</button>
        <button class="btn" data-a="levels">Level select</button>
        <button class="btn" data-a="menu">Main menu</button>
      </div>`);
    this.bindButtons(w);
    const close = () => { this.closeModal(w); g.paused = wasPaused; };
    w.querySelector('[data-a=resume]')!.addEventListener('click', close);
    w.querySelector('[data-a=restart]')!.addEventListener('click', () => { this.closeModal(w); delete save.designs[g.def.id]; persist(); this.startLevel(g.def, false); });
    w.querySelector('[data-a=settings]')!.addEventListener('click', () => this.settings());
    w.querySelector('[data-a=levels]')!.addEventListener('click', () => { this.closeModal(w); this.fade(() => this.showPicker(g.def.chapter)); });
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
      <p style="font-size:13px">Controls: left-drag draws, click-click draws straight, right-drag erases, Q switches ground/raised, mouse wheel zooms, WASD or middle-drag pans, Space starts.</p>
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
      c.querySelector('[data-a=yes]')!.addEventListener('click', () => { save.levels = {}; save.designs = {}; persist(); this.closeModal(c); this.closeModal(w); if (this.screen === 'menu') this.showMenu(); else if (this.screen === 'picker') this.showPicker(); });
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
