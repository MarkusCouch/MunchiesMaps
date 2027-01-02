// Diagrams of the user guide: docs/guide/diagrams/*.mmd -> docs/guide/images/diagrams/*.svg
//
// Usage:
//   npm run docs:diagrams                       # render every diagram
//   npm run docs:diagrams -- --png <folder>     # also write a PNG of each SVG there (to look at them)
//
// The diagrams have a hand-drawn look like the nightrides.cc stamp card: thick black, slightly wobbly
// boxes and arrows on white, with a plain sans-serif font. GitHub's own Mermaid renderer may not support
// that look, so they are rendered here once (Mermaid in Chromium, via Playwright) and committed as SVG.
// After Mermaid's layout, the boxes of a top-down chain are moved left and right (zig-zag) and every arrow
// is drawn anew as a wobbly curve with an open arrowhead (sketchInPage).
// The result is deterministic: fixed seeds and fixed element ids.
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
const ARROW_STROKE_WIDTH = 3;
// How far the boxes of a chain step left and right, as a share of the widest box.
const ZIGZAG = 0.18;
// Extra space between two boxes of a chain (px), for the curve of the arrow.
const EXTRA_GAP = 22;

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

/**
 * Runs in the page on the rendered SVG: moves the boxes of a top-down chain left and right (zig-zag) and
 * draws every arrow anew as a wobbly hand-drawn curve with an open arrowhead, like pen on a stamp card.
 * Deterministic: the wobble comes from a seeded generator. Returns the new SVG markup.
 */
function sketchInPage({ svgText, seed, ink, zigzag, extraGap, strokeWidth }) {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const holder = document.createElement('div');
  holder.innerHTML = svgText;
  document.body.appendChild(holder);
  const svg = holder.querySelector('svg');

  // Boxes, in chain order (top to bottom), shifted alternately left and right.
  const nodes = new Map();
  const groups = Array.from(svg.querySelectorAll('g.rough-node, g.node'));
  groups.forEach((g) => {
    const match = /translate\(\s*([-\d.]+)[ ,]+([-\d.]+)\s*\)/.exec(g.getAttribute('transform') || '');
    if (!match) return;
    const box = g.getBBox();
    const key = /-flowchart-(.+)-\d+$/.exec(g.id)?.[1];
    if (key) nodes.set(key, { g, x: Number(match[1]), y: Number(match[2]), box });
  });
  const ordered = Array.from(nodes.values()).sort((a, b) => a.y - b.y);
  const widest = Math.max(...ordered.map((n) => n.box.width));
  ordered.forEach((node, index) => {
    node.x += (index % 2 === 0 ? -1 : 1) * zigzag * widest;
    // More room between the boxes, so the arrows can swing.
    node.y += index * extraGap;
    node.g.setAttribute('transform', `translate(${node.x}, ${node.y})`);
  });

  // A smooth wobble across the curve: random offsets every ~40 px, eased between, none at the ends.
  const wobble = (points, amplitude) => {
    const knots = Array.from({ length: Math.max(3, Math.round(points.length / 6)) + 1 }, () => random() * 2 - 1);
    return points.map(([x, y, nx, ny], i) => {
      const t = i / (points.length - 1);
      const k = t * (knots.length - 1);
      const k0 = Math.floor(k);
      const f = (1 - Math.cos((k - k0) * Math.PI)) / 2;
      const noise = knots[k0] * (1 - f) + (knots[Math.min(k0 + 1, knots.length - 1)] || 0) * f;
      const taper = Math.sin(Math.PI * Math.min(1, t * 1.15));
      return [x + nx * noise * amplitude * taper, y + ny * noise * amplitude * taper];
    });
  };
  const smoothPath = (points) => {
    let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i += 1) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  };
  const stroke = (d, width) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', ink);
    path.setAttribute('stroke-width', String(width));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  };

  const layer = document.createElementNS(NS, 'g');
  layer.setAttribute('class', 'sketch-arrows');
  svg.querySelectorAll('path.flowchart-link').forEach((edge) => {
    const ids = /-L_(.+)_(.+)_\d+$/.exec(edge.id);
    const from = ids && nodes.get(ids[1]);
    const to = ids && nodes.get(ids[2]);
    if (!from || !to) return;
    const start = [from.x, from.y + from.box.y + from.box.height + 5];
    const end = [to.x, to.y + to.box.y - 7];
    const bend = (end[1] - start[1]) * 0.75;
    // An S-curve from the bottom of one box to the top of the next, sampled for the wobble.
    const curve = document.createElementNS(NS, 'path');
    curve.setAttribute('d', `M${start[0]} ${start[1]} C${start[0]} ${start[1] + bend} ${end[0]} ${end[1] - bend} ${end[0]} ${end[1]}`);
    svg.appendChild(curve);
    const length = curve.getTotalLength();
    const samples = [];
    const count = Math.max(12, Math.round(length / 7));
    for (let i = 0; i <= count; i += 1) {
      const at = (length * i) / count;
      const p = curve.getPointAtLength(at);
      const a = curve.getPointAtLength(Math.max(0, at - 0.5));
      const b = curve.getPointAtLength(Math.min(length, at + 0.5));
      const nl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      samples.push([p.x, p.y, -(b.y - a.y) / nl, (b.x - a.x) / nl]);
    }
    curve.remove();
    // Two passes, like the boxes: a pen that went over the line twice.
    [2.2, 1.6].forEach((amplitude, pass) => {
      layer.appendChild(stroke(smoothPath(wobble(samples, amplitude)), pass ? strokeWidth * 0.75 : strokeWidth));
    });
    // Open arrowhead at the end, slightly uneven.
    const tail = samples[samples.length - 4];
    const angle = Math.atan2(end[1] - tail[1], end[0] - tail[0]);
    const head = [0.5 + (random() - 0.5) * 0.12, -0.5 + (random() - 0.5) * 0.12].map((spread) => {
      const a = angle + Math.PI + spread;
      const size = 15 + random() * 3;
      return `M${end[0].toFixed(1)} ${end[1].toFixed(1)} L${(end[0] + Math.cos(a) * size).toFixed(1)} ${(end[1] + Math.sin(a) * size).toFixed(1)}`;
    }).join(' ');
    layer.appendChild(stroke(head, strokeWidth));
    edge.closest('g')?.remove();
  });
  svg.querySelector('g.nodes')?.parentNode.insertBefore(layer, svg.querySelector('g.nodes'));

  // New size: everything that is drawn, with a margin.
  const bounds = svg.getBBox();
  const margin = 10;
  svg.setAttribute('viewBox', `${(bounds.x - margin).toFixed(1)} ${(bounds.y - margin).toFixed(1)} ${(bounds.width + 2 * margin).toFixed(1)} ${(bounds.height + 2 * margin).toFixed(1)}`);
  const out = svg.outerHTML;
  holder.remove();
  return out;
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
      const rendered = await page.evaluate(async ({ id, text }) => (await window.mermaid.render(id, text)).svg, { id: `mm-${name}`, text: source });
      const sketched = await page.evaluate(sketchInPage, {
        svgText: rendered, seed: MERMAID_CONFIG.handDrawnSeed, ink: INK, zigzag: ZIGZAG, extraGap: EXTRA_GAP, strokeWidth: ARROW_STROKE_WIDTH
      });
      const svg = finishSvg(sketched);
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
