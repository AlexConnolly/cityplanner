import './ui/style.css';
import './dev';
import { pixImg, toolIcon } from './ui/icons';

const q = new URLSearchParams(location.search);
const ui = document.getElementById('ui')!;
const tools: [string, string, string][] = [['road', 'Road', '1'], ['highway', 'Highway', '2'], ['rail', 'Rail', '3'], ['path', 'Path', '4'], ['bus', 'Bus stop', '5'], ['station', 'Station', '6'], ['pier', 'Pier', '7'], ['airport', 'Airport', '8'], ['line', 'Lines', 'L'], ['erase', 'Erase', 'X']];
ui.innerHTML = `
<div id="hud-top">
  <div class="panel chip level-chip"><div class="lv-num">Level 7 · Riverside</div><div class="lv-name">Over the River</div><div class="lv-goal">Get 120 workers home by 6:30 PM</div></div>
  <div class="spacer"></div>
  <div class="panel chip clock"><div class="row"><div class="time">5:24<span class="ampm">PM</span></div><div class="home">${pixImg('person', '#24324a', 3)} 84/120</div></div>
    <div class="bar"><div class="fill" style="width:27%"></div></div><div class="bar"><div class="fill home" style="width:70%"></div></div></div>
  <div class="panel chip budget"><div class="row"><div class="spent">$18,400</div><div class="of">of $30,000</div></div>
    <div class="bar"><div class="fill" style="width:61%"></div><div class="mark" style="left:50%"></div><div class="mark" style="left:75%"></div></div>
    <div class="stars"><span>${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)} ≤ $15k</span><span>${pixImg('star', '#f6b93b', 2)}${pixImg('star', '#f6b93b', 2)} ≤ $22.5k</span></div></div>
  <button class="btn icon-btn">${pixImg('gear', '#24324a', 4)}</button>
</div>
<div id="side">
  <div class="panel lines"><h4>Transit lines</h4>
    <div class="line-row"><div class="sw" style="background:#e8524a"></div><div class="nm">Bus 1 · 3 stops</div><div class="veh"><button>${pixImg('minus', '#24324a', 2)}</button><img class="pix" src="${toolIcon('bus', 1)}" height="18"> 2<button>${pixImg('plus', '#24324a', 2)}</button></div></div>
    <div class="line-row"><div class="sw" style="background:#3b82f6"></div><div class="nm">Train 1 · 2 stations</div><div class="veh"><button>${pixImg('minus', '#24324a', 2)}</button>1<button>${pixImg('plus', '#24324a', 2)}</button></div></div>
  </div>
  <div class="panel undo"><button>${pixImg('undo', '#24324a', 3)}</button><button>${pixImg('redo', '#24324a', 3)}</button></div>
</div>
<div id="toolbar">
  <div class="panel level-toggle"><button class="on">Ground</button><button>Raised</button><div class="hint">Q to switch</div></div>
  <div class="panel tools">${tools.map(([t, n, k], i) => `${i === 4 || i === 8 ? '<div class="sep"></div>' : ''}<button class="tool ${i === 0 ? 'active' : ''}"><span class="key">${k}</span>${i === 4 ? '<span class="count">2 left</span>' : ''}<img src="${toolIcon(t as any, 2)}"><span class="name">${n}</span></button>`).join('')}</div>
</div>
<div id="go"><div class="panel speed"><button class="on">${pixImg('play', '#fff', 3)}</button><button>${pixImg('ff', '#24324a', 3)}</button><button>${pixImg('fff', '#24324a', 3)}</button></div>
<button class="btn primary big">${pixImg('play', '#fff', 4)} Start rush hour</button></div>
`;
if (q.get('modal') === 'brief') {
  const m = document.createElement('div');
  m.className = 'modal-wrap';
  m.innerHTML = `<div class="panel modal"><div class="kicker">Level 7 · Riverside</div><h2>Over the River</h2>
  <p>The new office park sits on the east bank, but everyone lives across the river. The old ferry was retired last spring.</p>
  <ul class="rules">
    <li>${pixImg('person', '#24324a', 3)} 120 workers leave from 5:00 PM</li>
    <li>${pixImg('coin', '#f6b93b', 3)} Budget $30,000</li>
    <li class="new"><img src="${toolIcon('raised', 1)}"> Bridges are built automatically over water<span class="tag">NEW</span></li>
    <li>${pixImg('leaf', '#26a37a', 3)} Protect nature: cut down at most 10 forest trees</li>
  </ul>
  <div class="tools-row">${['road', 'path', 'bus'].map((t) => `<div class="t ${t === 'bus' ? 'lim' : ''}"><img src="${toolIcon(t as any, 1)}">${t === 'bus' ? 'Bus stop ×4' : t}</div>`).join('')}</div>
  <div class="actions"><button class="btn">Level select</button><button class="btn primary">Let's build ${pixImg('play', '#fff', 3)}</button></div></div>`;
  ui.appendChild(m);
}
if (q.get('modal') === 'result') {
  const m = document.createElement('div');
  m.className = 'modal-wrap';
  m.innerHTML = `<div class="panel modal"><div class="kicker">Rush hour over</div><h2>Everyone made it home!</h2>
  <div class="result-stars"><img class="st on" src="${toolIconStar()}"><img class="st on" style="animation-delay:200ms" src="${toolIconStar()}"><img class="st" src="${toolIconStar()}"></div>
  <div class="stats"><div class="stat good"><div class="v">120/120</div><div class="l">On time</div></div><div class="stat"><div class="v">$18,400</div><div class="l">Spent</div></div><div class="stat"><div class="v">23 min</div><div class="l">Avg trip</div></div></div>
  <div class="goals"><div class="goal ok">${pixImg('check', '#1b7f5e', 3)} Everyone home by 6:30 PM</div><div class="goal ok">${pixImg('check', '#1b7f5e', 3)} Spend at most $22,500</div><div class="goal no">${pixImg('cross', '#5b6b84', 3)} Spend at most $15,000</div></div>
  <div class="actions"><button class="btn">Improve design</button><button class="btn primary">Next level ${pixImg('play', '#fff', 3)}</button></div></div>`;
  ui.appendChild(m);
}
function toolIconStar() { return (document.createElement('canvas'), pixImgSrc()); }
function pixImgSrc() { const d = document.createElement('div'); d.innerHTML = pixImg('star', '#f6b93b', 8); return (d.firstChild as HTMLImageElement).src; }
const tip = document.getElementById('tip')!;
tip.classList.remove('hidden'); tip.style.left = '700px'; tip.style.top = '420px';
tip.innerHTML = '<span class="cost">$4,200</span> · 5.2 tiles';
