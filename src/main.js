import './style.css';
import { createRoom } from './room.js';
import { narrative, secondsPerChapter } from './narrative.js';
import { updateAtmosphere } from './atmosphere.js';
import { createStoryWorld } from './world.js';

const shapes = {
  play: '<path d="m9 5 10 7-10 7Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M9 5v14M16 5v14" stroke-width="2.4"/>',
  replay: '<path d="M4 10a8 8 0 1 1 .6 6M4 4v6h6"/>',
};
const icon = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

document.querySelector('#app').innerHTML = `
  <main class="fairy-room" aria-label="一个没能成为英雄的小精灵：视觉故事">
    <div id="world"></div>
    <div class="scene" id="room" role="img" aria-label="手绘童话风的精灵房间，随着故事发展逐渐长成他的世界。拖动旋转，双击恢复视角。"></div>
    <div class="loading" id="loading" role="status"><span></span></div>
    <div class="quiet-controls">
      <h1 id="narration" aria-live="polite" aria-atomic="true"></h1>
      <div class="playback" aria-label="播放房间布置过程">
        <button id="play" type="button" aria-label="播放故事" title="播放 / 暂停">${icon('play')}</button>
        <div class="scrubber">
          <div class="track"><span id="track-fill"></span><i id="playhead"></i></div>
          <input id="progress" type="range" min="0" max="12" step="0.01" value="0" aria-label="故事进度" aria-valuetext="序章，空房间" />
        </div>
        <span class="month" id="month" aria-hidden="true">序章</span>
      </div>
    </div>
  </main>
`;

const $ = id => document.getElementById(id);
const world = createStoryWorld($('world'));
let room;
let progress = 0;
let playing = false;
let ready = false;
let lastTime = 0;
let hasInteracted = false;
let autoplayTimer;
let lastMonth = -1;
let lastPercent = -1;
let narrationAnimation;
let openingRemaining = 2.8;

function updateProgress(value) {
  progress = Math.max(0, Math.min(12, value));
  room?.setProgress(progress);
  updateAtmosphere(progress);
  world.setProgress(progress);
  document.body.dataset.scene = progress < .1 ? 'solitude' : progress < 3.1 ? 'wonder' : progress < 4.1 ? 'storm' : progress < 7.1 ? 'shelter' : progress < 8.1 ? 'spring' : 'night';
  $('progress').value = String(progress);
  $('track-fill').style.width = `${progress / 12 * 100}%`;
  $('playhead').style.left = `${progress / 12 * 100}%`;
  const month = Math.min(12, Math.ceil(progress - 0.001));
  if (month !== lastMonth) {
    $('month').textContent = month === 0 ? '序章' : `${String(month).padStart(2, '0')} / 12`;
    $('narration').replaceChildren(...(narrative[month].line.match(/[^，；。！？]+[，；。！？]?/g) || []).map(clause => { const span = document.createElement('span'); span.className = 'narration-clause'; span.textContent = clause; return span; }));
    if (!reducedMotion && lastMonth !== -1) {
      narrationAnimation?.cancel();
      narrationAnimation = $('narration').animate([{opacity:0, transform:'translateY(5px)'}, {opacity:1,transform:'translateY(0)'}],{duration:550,easing:'ease-out'});
    }
    lastMonth = month;
    lastPercent = -1;
  }
  const percent = Math.round(progress / 12 * 100);
  if (percent !== lastPercent) {
    $('progress').setAttribute('aria-valuetext', `${narrative[month].title}，故事进度 ${percent}%`);
    lastPercent = percent;
  }
}
function setPlaying(value) {
  if (value && ready && progress === 0 && openingRemaining <= 0) openingRemaining = 2.8;
  playing = value && ready;
  $('play').innerHTML = icon(playing ? 'pause' : progress >= 12 ? 'replay' : 'play');
  $('play').setAttribute('aria-label', playing ? '暂停播放' : progress >= 12 ? '重新播放故事' : '播放故事');
  $('play').setAttribute('aria-pressed', String(playing));
  document.body.classList.toggle('playing', playing);
}
function interact() { hasInteracted = true; clearTimeout(autoplayTimer); }
function scrub(value) { interact(); setPlaying(false); updateProgress(value); openingRemaining = progress === 0 ? 2.8 : 0; setPlaying(false); }

try {
  room = createRoom($('room'), {
    onReady() {
      ready = true;
      $('loading').classList.add('done');
      if (!reducedMotion) autoplayTimer = setTimeout(() => { if (!hasInteracted) setPlaying(true); }, 150);
    },
  });
  room.setProgress(0);
  room.setNight(false);
} catch (error) {
  console.error(error);
  $('loading').innerHTML = '<p>请用支持 WebGL 的浏览器打开这间小屋。</p>';
  $('play').disabled = true;
  $('progress').disabled = true;
}
updateProgress(0);
$('play').addEventListener('click', () => {
  interact();
  if (progress >= 12) updateProgress(0);
  setPlaying(!playing);
});
$('progress').addEventListener('input', event => scrub(Number(event.target.value)));
$('progress').addEventListener('pointerdown', () => { interact(); setPlaying(false); });
$('progress').addEventListener('keydown', event => {
  if (!['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 12 : ['ArrowRight', 'ArrowUp'].includes(event.key) ? Math.floor(progress + 0.001) + 1 : Math.ceil(progress - 0.001) - 1;
  scrub(next);
});
$('room').addEventListener('dblclick', () => room?.resetView());
document.addEventListener('keydown', event => {
  if (event.code === 'Space' && event.target === document.body) {event.preventDefault(); $('play').click();}
});
document.addEventListener('visibilitychange', () => { lastTime = 0; });
function frame(time) {
  const dt = lastTime ? Math.min((time - lastTime) / 1000, 0.1) : 0;
  lastTime = time;
  if (playing && !document.hidden) {
    if (openingRemaining > 0 && progress === 0) openingRemaining = Math.max(0, openingRemaining - dt);
    else updateProgress(progress + dt / secondsPerChapter);
    if (progress >= 12) setPlaying(false);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
