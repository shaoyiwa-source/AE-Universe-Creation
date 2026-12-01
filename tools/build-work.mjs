// AE Shinity — build a finished work (作品) from a showcase: one self-contained HTML file that plays the show anywhere,
// online or offline, with no settings, no studio and no network requests (paintings, music, fonts and program inside).
// Usage: node tools/build-work.mjs <showcase-id> <out.html> [--split]   e.g. node tools/build-work.mjs eternal dist/eternal.html
// --split: the web version — paintings and music sit beside the page as files (for hosts that limit a page's size)
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const id = process.argv[2] || 'eternal';
const out = path.resolve(process.argv[3] || path.join(root, 'dist', `ae-work-${id}.html`));

const { bundleModules } = await import(pathToFileURL(path.join(pub, 'gallery/export.js')).href);
const { SHOWCASES } = await import(pathToFileURL(path.join(pub, 'gallery/showcase.js')).href);
const SC = SHOWCASES[id];
if (!SC) throw new Error(`no showcase "${id}" (have: ${Object.keys(SHOWCASES).join(', ')})`);

const read = (p) => fs.readFileSync(path.join(pub, p), 'utf8');
const MIME = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', m4a: 'audio/mp4', mp3: 'audio/mpeg', mp4: 'video/mp4', webm: 'video/webm' };
const SPLIT = process.argv.includes('--split');
const copied = [];
const dataURL0 = (p) => `data:${MIME[p.split('.').pop().toLowerCase()] || 'application/octet-stream'};base64,${fs.readFileSync(path.join(pub, p)).toString('base64')}`;
const dataURL = (p) => { if (!SPLIT) return dataURL0(p); copied.push(p); return 'w/' + path.basename(p); };

// ---- the works this show plays: its own, plus the house collection it borrows (same table as app.js FALLBACK) ----
const appSrc = read('gallery/app.js');
const fallback = [...appSrc.slice(appSrc.indexOf('const FALLBACK'), appSrc.indexOf('].map(([en, src]')).matchAll(/\[\s*'[^']*',\s*'([^']+)'\s*\]/g)].map(m => m[1]);
const used = new Set([...(SC.intro ? SC.intro.items : []), ...SC.items].map(it => it.id));
const assets = {};
for (const w of SC.works || []) if (used.has(w.id)) assets[w.src] = dataURL(w.src);
fallback.forEach((src, i) => { if (used.has('ae' + String(i + 1).padStart(2, '0'))) assets[src] = dataURL(src); });
if (SC.settings.music === 'eternal') { const m = /ETERNAL_URL = '([^']+)'/.exec(read('gallery/audio.js'))[1]; assets[m] = dataURL(m); }

// ---- the program: every module in one inline script; the show programme is handed to the app before it starts ----
const MODULES = /const MODULES = \[([^\]]+)\]/.exec(read('gallery/export.js'))[1].match(/'([\w-]+)'/g).map(s => s.slice(1, -1));
const before = MODULES.filter(m => m !== 'app');
const bundle = bundleModules([...before, 'showcase'].map(name => ({ name, code: read(`gallery/${name}.js`) })))
  + 'window.__AE_SHOWCASES__ = __ae_showcase.SHOWCASES;\n'
  + bundleModules([{ name: 'app', code: read('gallery/app.js') }]);

const fonts = read('assets/fonts/ae-embed.css');
const css = read('gallery/gallery.css');
const logo = dataURL0('assets/ae-three-rings-transparent.webp');
const title = (SC.title.zh || SC.title.en).replace(/[<&]/g, '');
const work = { v: 1, showcase: id, title: SC.title, builtAt: new Date().toISOString(), assets };
const manifest = JSON.stringify(work).replace(/</g, '\\u003c');

const page = read('gallery.html')
  .replace(/<link rel="preconnect"[^>]*>\s*/g, '')
  .replace(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>\s*/g, '')
  .replace(/<link rel="(?:icon|apple-touch-icon)"[^>]*>\s*/g, '')
  .replace(/<link rel="stylesheet" href="gallery\/gallery\.css[^"]*">/, () => `<style>\n${fonts}\n${css}\n</style>\n<link rel="icon" href="${logo}">`)
  .replace(/<title>[^<]*<\/title>/, () => `<title>${title} · AE Universe Creation</title>\n<meta name="ae-work" content="${id}">`)
  .replace(/src="assets\/ae-three-rings-transparent\.webp"/g, () => `src="${logo}"`)
  .replace(/<script type="module" src="gallery\/app\.js[^"]*"><\/script>/, () => `<script>window.__AE_WORK__ = ${manifest};</script>\n<script type="module">\n${bundle}\n</script>`);

const leftovers = page.match(/(?:src|href)="(?!data:|#|https:\/\/ae-universe-creation)[^"]+"/g) || [];
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
for (const p of copied) { fs.mkdirSync(path.join(path.dirname(out), 'w'), { recursive: true }); fs.copyFileSync(path.join(pub, p), path.join(path.dirname(out), 'w', path.basename(p))); }
console.log(`${path.relative(root, out)} · ${(fs.statSync(out).size / 1048576).toFixed(1)} MB · ${Object.keys(assets).length} embedded files${leftovers.length ? ' · external refs: ' + leftovers.join(' ') : ''}`);
