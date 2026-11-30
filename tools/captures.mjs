// Captures de MicroLearn (vue apprenant), une par gabarit, dans les trois langues — à relancer au lieu de refaire les captures à la main.
//
//   node tools/captures.mjs                 → docs/captures/<lang>/<nom>.png (1200 × 630, format des aperçus réseaux sociaux)
//   node tools/captures.mjs --taille 1280x800 --site http://localhost/edu-fpar/micro-learning-app/
//
// Rien n'est changé dans l'appli : le guide et le pair (DUOS, un par capture) sont choisis dans le navigateur (localStorage
// mls.cast). Le cours est le cours exemple du Studio (js/studio/sample*.js),
// passé à view.html dans l'adresse. Les captures se font sur le site en ligne par défaut (pousser avant).
// Besoin : puppeteer-core (cherché ici, sinon dans artifacts/pdf-page-turner) et Edge ou Chrome installé.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const SITE = arg('site', 'https://edu-fpar.github.io/micro-learning-app/');
const [W, H] = arg('taille', '1200x630').split('x').map(Number);
const OUT = path.resolve(APP, arg('sortie', 'docs/captures'));

// Duos guide / pair (identifiants de assets/characters/catalog.js), un nouveau à chaque capture, dans l'ordre :
// la diversité du catalogue doit se voir d'une image à l'autre (femmes et hommes, jeunes et seniors, origines,
// handicaps), avec une majorité de guides femmes. Amina n'ouvre pas la série (c'est déjà le guide par défaut).
const DUOS = [
  { mentor: 'ines', peer: 'tom' }, { mentor: 'fatou', peer: 'jose' }, { mentor: 'karan', peer: 'lea' },
  { mentor: 'mei', peer: 'malik' }, { mentor: 'amina', peer: 'lucas' }, { mentor: 'jose', peer: 'mei' },
  { mentor: 'lea', peer: 'noah' }, { mentor: 'sam', peer: 'fatou' }, { mentor: 'malik', peer: 'amina' },
  { mentor: 'fatou', peer: 'tom' }, { mentor: 'noah', peer: 'ines' }, { mentor: 'mei', peer: 'karan' },
  { mentor: 'ines', peer: 'sam' }, { mentor: 'tom', peer: 'lea' },
];
let n = 0;

// Slides du cours exemple (0 = première slide) et ce qu'on fait avant la capture
const PLAN = [
  { nom: '01-titre', slide: 0 },
  { nom: '02-sms', slide: 1, faire: async p => { await clic(p, '.sms-all'); } },
  { nom: '03-cartes', slide: 4, faire: async p => { await p.$$eval('.fc-card', c => { c[0] && c[0].click(); c[2] && c[2].click(); }); } },
  { nom: '04-frise', slide: 5 },
  { nom: '05-onglets', slide: 6 },
  { nom: '06-image-cliquable', slide: 7 },
  { nom: '07-quiz', slide: 9, faire: async p => { await clic(p, '.quiz-choice[data-i="1"]'); await clic(p, '.quiz-validate'); } },
  { nom: '08-dialogue', slide: 11 },
];

const req = createRequire(import.meta.url);
let puppeteer;
for (const base of [APP, 'C:/Users/fxp33/PortableApps/UwAmp/www/artifacts/pdf-page-turner']) {
  try { puppeteer = (await import('file:///' + createRequire(base + '/package.json').resolve('puppeteer-core').replace(/\\/g, '/'))).default; break; } catch { /* suivant */ }
}
if (!puppeteer) { console.error('puppeteer-core introuvable (npm i puppeteer-core)'); process.exit(1); }
const NAV = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(f => fs.existsSync(f));

function exemple(fichier) {
  const ctx = { window: {} }; ctx.MLS = ctx.window.MLS = {};
  vm.runInNewContext(fs.readFileSync(path.join(APP, 'js/studio', fichier), 'utf8'), ctx);
  const m = ctx.MLS;
  const v = m.sampleCourse || Object.values(m.samples || {})[0];
  return Array.isArray(v) ? v.join('\n') : v;
}
const MD = { fr: exemple('sample.js'), en: exemple('sample-en.js'), es: exemple('sample-es.js') };
const pause = ms => new Promise(r => setTimeout(r, ms));
async function clic(p, sel) { const e = await p.$(sel); if (e && await e.isVisible()) { await e.click(); await pause(900); } }

const browser = await puppeteer.launch({ executablePath: NAV, headless: 'new', defaultViewport: { width: W, height: H, deviceScaleFactor: 1 } });
try {
  for (const lang of ['fr', 'en', 'es']) {
    const dir = path.join(OUT, lang); fs.mkdirSync(dir, { recursive: true });
    for (const etape of [{ nom: '00-accueil', slide: -1 }, ...PLAN]) {
      const duo = DUOS[n++ % DUOS.length];   // un duo différent à chaque capture
      const ctx = await browser.createBrowserContext();
      const p = await ctx.newPage();
      await p.goto(SITE + 'docs/', { waitUntil: 'domcontentloaded' });   // même origine : on prépare le stockage
      await p.evaluate((c, l) => { localStorage.clear(); localStorage.setItem('mls.cast', JSON.stringify(c)); localStorage.setItem('mls.ui.lang', JSON.stringify(l)); }, duo, lang);
      await p.goto(SITE + 'view.html?lang=' + lang + '#md=' + encodeURIComponent(MD[lang]), { waitUntil: 'networkidle0' });
      await pause(1500);
      if (etape.slide >= 0) {
        await clic(p, '[data-w="start"]');
        for (let i = 0; i < etape.slide; i++) { await p.keyboard.press('ArrowRight'); await pause(250); }
        await pause(1600);
        if (etape.faire) await etape.faire(p);
      }
      await p.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
      await pause(400);
      await p.screenshot({ path: path.join(dir, etape.nom + '.png') });
      console.log(lang, etape.nom, duo.mentor + ' + ' + duo.peer);
      await ctx.close();
    }
  }
} finally { await browser.close(); }
console.log('→', OUT);
