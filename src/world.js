import './world.css';

const NS = 'http://www.w3.org/2000/svg';
const noise = n => { const v = Math.sin(n * 127.1 + 31.7) * 43758.5453; return v - Math.floor(v); };
const phases = ['solitude', 'wonder', 'storm', 'shelter', 'spring', 'night'];
const palettes = [
  ['#e9e4d5', '#f8f4e9', '#867f6f', '#b8b09d'],
  ['#d7b978', '#fff3c9', '#876b42', '#c59d55'],
  ['#344d69', '#afc1c8', '#1f354f', '#687f93'],
  ['#b77e68', '#f7dfbb', '#775f50', '#c79b76'],
  ['#789b75', '#e4ebc7', '#405e45', '#a3b779'],
  ['#222b52', '#586684', '#131d3d', '#8898b2'],
];

function tree(x, y, scale, color, bare = false, flip = false) {
  const branches = `<path d="M0 350C-12 261 18 205 2 112C-3 69 9 20 0-70M5 194C-48 159-62 111-93 71M-38 151L-103 139M-60 119L-64 48M8 121C48 87 69 24 88-4M49 69L106 48M65 39L60-22M3 268C50 222 80 199 123 163M61 213L109 220M90 189L94 140"/>`;
  const leaves = bare ? '' : Array.from({length: 16}, (_, i) => {
    const a = i * 2.4, lx = Math.cos(a) * (45 + noise(i) * 65), ly = 5 + noise(i + 70) * 190;
    return `<path d="M0 0Q-29-29 0-53Q21-25 0 0M0 0L0-45" transform="translate(${lx.toFixed(1)} ${ly.toFixed(1)}) rotate(${i * 31})" fill="${color}" fill-opacity=".21" stroke-width="1.1"/>`;
  }).join('');
  return `<g transform="translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})" fill="none" stroke="${color}" stroke-linecap="round" stroke-linejoin="round" stroke-width="3.3">${branches}<g transform="translate(3 -2)" opacity=".19" stroke-width="1">${branches}</g>${leaves}</g>`;
}

function windmill(x, y, scale, color) {
  return `<g transform="translate(${x} ${y}) scale(${scale})" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"><path d="M-19 79L-12 5Q0-6 13 5L21 79ZM-16 78Q0 74 22 79M-14 8L0-8L16 8M-5 76L-5 58Q1 49 6 58L7 76"/><g class="world-windmill-sails"><path d="M0 15L-31-21L-24-28L7 8M0 15L36-16L43-8L8 23M0 15L31 51L23 58L-7 23M0 15L-36 46L-43 39L-7 8"/><path d="M-25-12L-17-18M-17-3L-9-10M24-5L31 3M15 3L22 12M22 39L15 46M14 30L7 37M-25 31L-32 23M-16 23L-23 15" stroke-width="1"/></g></g>`;
}

function foliage(color, spring) {
  return Array.from({length: spring ? 20 : 10}, (_, i) => {
    const right = i % 2, x = right ? 1530 - noise(i) * 70 : 70 + noise(i) * 70;
    const y = 180 + noise(i + 20) * 650, rot = right ? -40 - noise(i) * 45 : 40 + noise(i) * 45;
    return `<g transform="translate(${x} ${y}) rotate(${rot})" fill="none" stroke="${color}" stroke-width="1.5" opacity=".55"><path d="M0 120Q-6 62 0-25"/>${Array.from({length:5},(_,j)=>`<path d="M0 ${j*24}Q-54 ${j*24-37}-44 ${j*24-58}Q-1 ${j*24-47}0 ${j*24}M0 ${j*24+9}Q46 ${j*24-25}43 ${j*24-45}Q5 ${j*24-35}0 ${j*24+9}" fill="${color}" fill-opacity=".13"/>`).join('')}</g>`;
  }).join('');
}

function illustration(index, uid) {
  const [edge, center, ink, accent] = palettes[index];
  const id = `${uid}-${index}`;
  let details = '';
  if (index === 0) {
    details = `<g opacity=".28" stroke="${ink}" fill="none"><path d="M90 800Q185 775 259 810M1290 782Q1411 744 1530 790M1340 820Q1446 803 1490 819"/>${windmill(1320, 260, .65, ink)}</g>`;
  }
  if (index === 1) {
    details = `<g stroke="${ink}" fill="none" opacity=".48"><circle cx="1315" cy="166" r="62" stroke-width="1.7"/><circle cx="1318" cy="168" r="67" stroke-dasharray="5 9" stroke-width=".8"/>${Array.from({length:20},(_,i)=>{const a=i*Math.PI/10;return `<path d="M${1315+Math.cos(a)*78} ${166+Math.sin(a)*78}L${1315+Math.cos(a)*91} ${166+Math.sin(a)*91}"/>`;}).join('')}<path d="M74 175C177 86 268 232 194 256C143 272 115 221 145 198C197 159 249 207 333 133M1181 381C1351 294 1461 399 1390 449C1334 489 1271 425 1315 391" stroke-width="1.3" stroke-dasharray="1 0"/></g>${windmill(216,310,1.3,ink)}<g fill="${accent}" opacity=".55"><path d="M340 131l5 17 17 5-17 6-5 17-6-17-17-6 17-5Z"/><path d="M1240 280l4 13 13 4-13 4-4 13-4-13-13-4 13-4Z"/></g>`;
  }
  if (index === 2) {
    details = `<g class="world-storm-clouds" filter="url(#${id}-bleed)" fill="${ink}"><path opacity=".8" d="M-80-60H1640V119Q1520 194 1420 107Q1310 204 1188 114Q1100 181 996 73Q870 135 768 43Q608 142 514 56Q389 175 273 83Q164 182 35 111L-80 178Z"/><path opacity=".55" d="M-45 61Q26 16 103 87Q168 42 236 116Q329 87 363 153Q434 136 493 205Q326 175 255 215Q113 243-45 201ZM1135 165Q1173 90 1245 139Q1325 70 1393 128Q1508 86 1644 163V263Q1478 279 1396 225Q1266 247 1135 165Z"/></g><g class="world-rain" stroke="#dce5e6" stroke-linecap="round">${Array.from({length:100},(_,i)=>{const x=noise(i+9)*1760-80,y=noise(i+171)*1120-80;return `<path d="M${x.toFixed(1)} ${y.toFixed(1)}l-25 59" opacity="${(.12+noise(i+99)*.24).toFixed(2)}" stroke-width="${i%4===0?1.7:.8}"/>`;}).join('')}</g><g stroke="#253c57" fill="none" opacity=".33">${Array.from({length:24},(_,i)=>`<path d="M${i*77-100} ${82+noise(i)*80}l190-47"/>`).join('')}</g>`;
  }
  if (index === 3) {
    details = `<g fill="none" stroke="${accent}" opacity=".5"><path d="M-30 148Q142 101 274 192T545 190M1085 158Q1277 67 1640 169M-30 161Q135 117 273 205M1165 183Q1396 125 1630 196" stroke-width="2"/></g><g fill="#f5c58d" opacity=".42"><path d="M50 121Q153 52 265 133Q237 178 146 178Q52 189 50 121Z"/><path d="M1265 140Q1404 51 1570 139Q1531 202 1423 208Q1323 198 1265 140Z"/></g>${Array.from({length:7},(_,i)=>{const x=176+i*41,y=260+Math.sin(i)*23;return `<path d="M${x-8} ${y+4}q8-14 17 0q9-14 16 0" fill="none" stroke="${ink}" opacity=".35" stroke-width="1.5"/>`;}).join('')}`;
  }
  if (index === 4) {
    details = foliage(ink,true)+`<g fill="#e9d2b6" stroke="#846d62" stroke-width="1.2" opacity=".85">${[ [180,295],[1405,365],[266,735],[1325,790],[111,590],[1485,640] ].map(([x,y],i)=>`<g class="world-flower" transform="translate(${x} ${y}) rotate(${i*17})"><path d="M0 0C-31-7-33-36-14-31C-16-57 15-57 14-31C37-36 36-7 9 0C34 16 13 41 0 18C-17 40-36 15 0 0Z"/><circle cy="0" r="5" fill="#c7a761"/></g>`).join('')}</g><g fill="#f2e9c3" opacity=".7">${Array.from({length:16},(_,i)=>`<path class="world-petal" style="--delay:-${i*.71}s" d="M${noise(i)*1600} ${noise(i+30)*1000}q-8-15 6-21q12 15-6 21Z"/>`).join('')}</g>`;
  }
  if (index === 5) {
    details = `<g opacity=".85"><path d="M1350 102C1307 139 1323 195 1371 205C1311 225 1268 183 1287 137C1300 112 1326 99 1350 102Z" fill="#eee0b7" stroke="#b3b1a0" stroke-width="1.5"/><path d="M1290 142Q1272 190 1320 211" fill="none" stroke="#faf1ce" opacity=".45"/></g><g fill="#ece2c0" stroke="#ece2c0">${Array.from({length:72},(_,i)=>{const x=noise(i+61)*1560+20,y=noise(i+123)*740+35,s=.9+noise(i+5)*1.9;return i%8===0?`<path class="world-star" style="--delay:-${i*.4}s" d="M${x} ${y-s*3}v${s*6}m${-s*3} ${-s*3}h${s*6}" stroke-width=".8" opacity=".8"/>`:`<circle class="world-star" style="--delay:-${i*.4}s" cx="${x}" cy="${y}" r="${s*.6}" opacity="${.28+noise(i)*.5}"/>`;}).join('')}</g><g fill="none" stroke="#b5becf" opacity=".25"><path d="M145 202L223 148L274 238L345 174M223 148L210 95" stroke-dasharray="3 5"/></g><g fill="#f4d091">${Array.from({length:24},(_,i)=>`<circle class="world-firefly" style="--delay:-${i*.65}s" cx="${noise(i+50)*1400+100}" cy="${410+noise(i+81)*500}" r="${1.3+noise(i)*1.7}"/>`).join('')}</g>`;
  }
  const trunks = tree(38,370,1.52,ink,index<2||index===2)+tree(1555,370,1.6,ink,index<2||index===2,true)+tree(145,568,.87,accent,index===0)+tree(1456,560,.94,accent,index===0,true);
  return `<svg xmlns="${NS}" viewBox="0 0 1600 1000" preserveAspectRatio="none" aria-hidden="true"><defs><radialGradient id="${id}-wash"><stop offset="0" stop-color="${center}"/><stop offset=".43" stop-color="${center}"/><stop offset="1" stop-color="${edge}"/></radialGradient><radialGradient id="${id}-amber"><stop stop-color="#edbf79" stop-opacity=".45"/><stop offset="1" stop-color="#d19a61" stop-opacity="0"/></radialGradient><filter id="${id}-bleed" x="-10%" y="-20%" width="120%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".009 .022" numOctaves="2" seed="8" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="17"/></filter></defs><rect width="1600" height="1000" fill="url(#${id}-wash)"/>${index===5?`<ellipse cx="800" cy="530" rx="590" ry="430" fill="url(#${id}-amber)"/>`:''}<g class="world-distant-wood" opacity="${index===2?.28:.17}">${tree(290,340,1.1,ink,true)}${tree(1310,310,1.2,ink,true,true)}</g>${details}<g class="world-forest-frame" opacity="${index===0?.45:index===2?.8:.66}">${trunks}</g>${index===4?'':foliage(ink,false)}<g stroke="${ink}" stroke-width=".7" opacity=".1" fill="none">${Array.from({length:35},(_,i)=>{const left=i%2===0,x=left?noise(i)*220:1380+noise(i)*220,y=650+noise(i+7)*340;return `<path d="M${x} ${y}l${left?45:-45}-28"/>`;}).join('')}</g></svg>`;
}

let serial = 0;
export function createStoryWorld(container) {
  const uid = `story-world-${++serial}`;
  container.classList.add('story-world');
  container.setAttribute('aria-hidden', 'true');
  const layers = phases.map((phase, index) => {
    const layer = document.createElement('div');
    layer.className = `world-layer world-${phase}`;
    layer.innerHTML = illustration(index, uid);
    container.appendChild(layer);
    return layer;
  });
  let active = -1;
  function setProgress(value) {
    const p = Math.max(0, Math.min(12, Number(value) || 0));
    // A chapter starts just above its preceding integer; atmosphere follows its first sentence.
    const next = p < .1 ? 0 : p < 3.1 ? 1 : p < 4.1 ? 2 : p < 7.1 ? 3 : p < 8.1 ? 4 : 5;
    if (next === active) return;
    active = next;
    container.dataset.phase = phases[next];
    layers.forEach((layer, i) => layer.classList.toggle('is-active', i === next));
  }
  setProgress(0);
  return { setProgress, dispose() { layers.forEach(layer => layer.remove()); container.classList.remove('story-world'); delete container.dataset.phase; } };
}
