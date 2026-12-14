// Menghasilkan public/js/icons.js dari paket lucide-static (ISC license).
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'node_modules', 'lucide-static', 'icons');
const map = {
  cap: 'graduation-cap', user: 'user', login: 'log-in', logout: 'log-out', home: 'layout-dashboard',
  edit: 'file-pen-line', users: 'users', upload: 'cloud-upload', bell: 'bell', chart: 'chart-column',
  arrow: 'arrow-right', chevron: 'chevron-right', eye: 'eye', eyeoff: 'eye-off', lock: 'lock', menu: 'menu',
  x: 'x', check: 'check', checkcircle: 'circle-check', alert: 'circle-alert', warn: 'triangle-alert',
  clock: 'clock', calendar: 'calendar-days', file: 'file-text', download: 'download', trash: 'trash-2',
  pencil: 'pencil', plus: 'plus', search: 'search', send: 'send', bulb: 'lightbulb', trophy: 'trophy',
  building: 'landmark', shield: 'shield-check', key: 'key-round', refresh: 'refresh-cw', sliders: 'sliders-horizontal',
  megaphone: 'megaphone', userplus: 'user-plus', clipboard: 'clipboard-check', message: 'message-square',
  history: 'history', info: 'info', mail: 'mail', phone: 'phone', pin: 'map-pin', sun: 'sun', moon: 'moon',
  book: 'book-open', gauge: 'gauge', copy: 'copy', ban: 'ban', power: 'power', camera: 'camera', filetext: 'file-check',
  target: 'target', workflow: 'workflow', route: 'route', list: 'list-checks', layers: 'layers'
};
let out = '// Dibuat otomatis oleh scripts/build-icons.js dari lucide-static (lisensi ISC)\nconst P = {\n';
for (const [k, f] of Object.entries(map)) {
  const file = path.join(dir, f + '.svg');
  if (!fs.existsSync(file)) { console.error('TIDAK ADA:', f); process.exitCode = 1; continue; }
  const inner = fs.readFileSync(file, 'utf8').replace(/<svg[^>]*>/, '').replace('</svg>', '').replace(/<!--[\s\S]*?-->/g, '').replace(/\s*\n\s*/g, '').trim();
  out += `  ${k}: ${JSON.stringify(inner)},\n`;
}
out += `};
export function icon(name, size = 20, cls = '') {
  const p = P[name];
  if (!p) return '';
  return \`<svg class="ic \${cls}" width="\${size}" height="\${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">\${p}</svg>\`;
}
export const ICON_NAMES = Object.keys(P);
`;
fs.writeFileSync(path.join(__dirname, '..', 'public', 'js', 'icons.js'), out);
console.log('ok', Object.keys(map).length);
