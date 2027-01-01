// Diagrams of the user guide: docs/guide/diagrams/*.mmd -> docs/guide/images/diagrams/*.svg
//
// Usage:
//   npm run docs:diagrams                       # render every diagram
//   npm run docs:diagrams -- --png <folder>     # also write a PNG of each SVG there (to look at them)
//
// The diagrams have a hand-drawn look like the nightrides.cc stamp card: thick black, slightly wobbly
// boxes and arrows on white, with a plain sans-serif font. GitHub's own Mermaid renderer may not support
// that look, so they are rendered here once (Mermaid in Chromium, via Playwright) and committed as SVG.
// The result is deterministic: a fixed hand-drawn seed and fixed element ids.
//
// Set PW_CHROMIUM_PATH to use a pre-installed Chromium.
import { chromium } from 'playwright';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIR = path.join(repoRoot, 'docs', 'guide', 'diagrams');
const OUT_DIR = path.join(repoRoot, 'docs', 'guide', 'images', 'diagrams');
const MERMAID_JS = createRequire(import.meta.url).resolve('mermaid/dist/mermaid.min.js');

// Shown by the viewer's own fonts (an SVG in an <img> cannot load web fonts): a system sans-serif
// everywhere. Written into the SVG as a CSS value, never as one quoted family name.
const FONT_STACK = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
const INK = '#111111';

const MERMAID_CONFIG = {
  startOnLoad: false,
  securityLevel: 'strict',
  // Plain SVG text instead of HTML in <foreignObject>: renders in every image viewer.
  htmlLabels: false,
  look: 'handDrawn',
  handDrawnSeed: 42,
  theme: 'base',
  fontFamily: FONT_STACK,
  themeVariables: {
    fontFamily: FONT_STACK,
    fontSize: '18px',
    background: '#ffffff',
    mainBkg: '#ffffff',
    primaryColor: '#ffffff',
    secondaryColor: '#ffffff',
    tertiaryColor: '#ffffff',
    primaryTextColor: INK,
    textColor: INK,
    primaryBorderColor: INK,
    nodeBorder: INK,
    lineColor: INK,
    edgeLabelBackground: '#ffffff'
  },
  markdownAutoWrap: false,
  // Line breaks come from <br/> in the sources; no automatic wrapping.
  flowchart: { htmlLabels: false, curve: 'natural', padding: 20, nodeSpacing: 46, rankSpacing: 40, wrappingWidth: 400, useMaxWidth: false },
  // Thick ink like a felt pen (the box outlines are set in finishSvg).
  themeCSS: `
    .flowchart-link { stroke: ${INK} !important; stroke-width: 3px !important; stroke-linecap: round; }
    marker path, .marker { fill: ${INK} !important; stroke: ${INK} !important; }
    text, .nodeLabel, .label { font-family: ${FONT_STACK} !important; fill: ${INK}; }
  `
};
const BOX_STROKE_WIDTH = 2.6;

function parseArgs(argv) {
  const args = { png: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--png') args.png = path.resolve(argv[++i]);
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('node scripts/docs-diagrams.mjs [--png <folder>]');
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${argv[i]}`);
      process.exit(2);
    }
  }
  return args;
}

/** Fixed size, white background and the font stack, so the SVG looks the same in every viewer. */
function finishSvg(svg) {
  const viewBox = /viewBox="([\d.\s-]+)"/.exec(svg)?.[1];
  if (!viewBox) throw new Error('SVG without viewBox');
  const [minX, minY, width, height] = viewBox.trim().split(/\s+/).map(Number);
  let out = svg
    // The white hand-drawn fill hatching is invisible on white paper but most of the file: drop it.
    .replace(/<path d="[^"]*" stroke="#ffffff" stroke-width="[\d.]+" fill="none"[^>]*><\/path>/g, '')
    // Box outlines: felt pen instead of a fine liner.
    .replace(/(<path d="[^"]*" stroke="#111111" )stroke-width="[\d.]+"/g, `$1stroke-width="${BOX_STROKE_WIDTH}" stroke-linecap="round"`)
    // Layout data Mermaid keeps for interactivity; not needed in an image.
    .replace(/\sdata-points="[^"]*"/g, '')
    // Mermaid sets width="100%", a height and a max-width style; an <img> needs the real size.
    .replace(/<svg([^>]*?)\swidth="[^"]*"/, '<svg$1')
    .replace(/<svg([^>]*?)\sheight="[^"]*"/, '<svg$1')
    .replace(/<svg([^>]*?)\sstyle="[^"]*"/, '<svg$1')
    // The hand-drawn strokes have many points: one decimal is plenty and halves the file.
    .replace(/(\sd="[^"]*")/g, (attr) => attr.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10)))
    .replace('<svg', `<svg width="${Math.ceil(width)}" height="${Math.ceil(height)}"`)
    // Font families written as one quoted name ("a, b, sans-serif") match no font: use the stack.
    .replace(/font-family:\s*"[^"]*"/g, `font-family:${FONT_STACK}`)
    .replace(/font-family="[^"]*"/g, `font-family='${FONT_STACK.replace(/"/g, '')}'`);
  // White paper behind everything (also in dark mode viewers).
  out = out.replace(/(<svg[^>]*>)/, `$1<rect x="${minX - 2}" y="${minY - 2}" width="${width + 4}" height="${height + 4}" fill="#ffffff"/>`);
  return out.endsWith('\n') ? out : `${out}\n`;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const sources = readdirSync(SOURCE_DIR).filter((f) => f.endsWith('.mmd')).sort();
  if (!sources.length) throw new Error(`No .mmd files in ${SOURCE_DIR}`);
  mkdirSync(OUT_DIR, { recursive: true });
  if (args.png) mkdirSync(args.png, { recursive: true });

  const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage({ deviceScaleFactor: 2 });
    await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    await page.addScriptTag({ path: MERMAID_JS });
    await page.evaluate((config) => window.mermaid.initialize(config), MERMAID_CONFIG);
    for (const file of sources) {
      const name = path.basename(file, '.mmd');
      const source = readFileSync(path.join(SOURCE_DIR, file), 'utf8');
      const raw = await page.evaluate(async ({ id, text }) => (await window.mermaid.render(id, text)).svg, { id: `mm-${name}`, text: source });
      const svg = finishSvg(raw);
      const target = path.join(OUT_DIR, `${name}.svg`);
      writeFileSync(target, svg);
      console.log(`  ${path.relative(repoRoot, target)}`);
      if (args.png) {
        // Shown as an image, like GitHub does, to check fonts and strokes.
        const preview = await browser.newPage({ deviceScaleFactor: 2 });
        const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
        await preview.setContent(`<!doctype html><body style="margin:0;background:#888"><img src="${dataUrl}"></body>`);
        await preview.locator('img').screenshot({ path: path.join(args.png, `${name}.png`) });
        await preview.close();
      }
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
