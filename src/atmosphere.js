// Paper and surrounding light change with the emotional arc of the story.
const stops = [
  [0, '#e9e8db', '#d0d7cc', '#536053'],
  [1, '#f2e6ca', '#ddd5b7', '#665d43'],
  [3, '#f1e4c7', '#d2d4b8', '#625d43'],
  [4, '#d6dfe0', '#aebfc7', '#4c6570'],
  [5, '#e1dfd3', '#c1c9c2', '#566458'],
  [7, '#eee3cd', '#d0d3b9', '#616347'],
  [8, '#e8ecd3', '#bfceb1', '#536646'],
  [9, '#e8dfd0', '#c4c5bb', '#67614f'],
  [10, '#e4d8ce', '#b8bcc3', '#625d60'],
  [12, '#e9d7bf', '#b4bec0', '#645946'],
];
const rgb = hex => hex.match(/\w\w/g).map(v => parseInt(v, 16));
const mix = (a,b,t) => `rgb(${rgb(a).map((v,i) => Math.round(v + (rgb(b)[i]-v)*t)).join(',')})`;
export function updateAtmosphere(progress) {
  const next = stops.findIndex(stop => stop[0] >= progress);
  const i = Math.max(1, next === -1 ? stops.length - 1 : next);
  const a = stops[i-1], b = stops[i];
  const t = Math.max(0,Math.min(1,(progress-a[0])/(b[0]-a[0])));
  const eased = t*t*(3-2*t);
  const style = document.documentElement.style;
  style.setProperty('--paper-center', mix(a[1],b[1],eased));
  style.setProperty('--paper-edge', mix(a[2],b[2],eased));
  style.setProperty('--ink', mix(a[3],b[3],eased));
}
