import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSchemes } from '../tools/validate.mjs';
import {
  generateGallery,
  generateGalleryHtml,
  generateGalleryJs,
  contrastRatio,
  escapeHtml,
} from '../tools/generate-gallery.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const galleryPath = join(root, 'dist', 'gallery', 'index.html');
const galleryJsPath = join(root, 'dist', 'gallery', 'gallery.js');
const schemes = loadSchemes().map((x) => x.data);

test('dist/gallery/index.html is deterministic, attributed, CSP-hardened, and has no remote external assets', () => {
  const html = readFileSync(galleryPath, 'utf8');
  assert.equal(html, generateGalleryHtml(schemes));
  assert.match(html, /Paul Tol/);
  assert.match(html, /NOTICE/);
  assert.match(html, /not affiliated with or endorsed by Paul Tol/);
  assert.match(html, /<h1>Colorblind-Safe Colour Schemes — Reference Gallery<\/h1>/);
  assert.doesNotMatch(html, /<h1>Paul Tol Colour Schemes/);

  // Canonical URL & OpenGraph / Twitter metadata
  assert.match(html, /<link rel="canonical" href="https:\/\/tol-palettes\.kidthales\.com\/" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/tol-palettes\.kidthales\.com\/" \/>/);
  assert.match(html, /<meta name="twitter:card" content="summary" \/>/);

  // Content-Security-Policy compliance with base-uri and form-action hardening
  assert.match(
    html,
    /<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'none';" \/>/,
  );

  // External script reference to gallery.js
  assert.match(html, /<script src="gallery\.js" defer><\/script>/);

  // Zero inline <script> tags permitted
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/i);

  // Forbid remote stylesheets, scripts, images, or iframes
  assert.doesNotMatch(html, /<link\b[^>]*rel=["']stylesheet["']/i);
  assert.doesNotMatch(html, /<script\b[^>]*src=["'](?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /<img\b[^>]*src=["'](?:https?:|\/\/)/i);
  assert.doesNotMatch(html, /<iframe\b/i);
});

test('dist/gallery/gallery.js exists, carries attribution, and matches generator output', () => {
  assert.ok(existsSync(galleryJsPath), 'dist/gallery/gallery.js must exist');
  const js = readFileSync(galleryJsPath, 'utf8');
  assert.equal(js, generateGalleryJs());
  assert.match(js, /Paul Tol/);
  assert.match(js, /NOTICE/);
  assert.match(js, /not affiliated with or endorsed by Paul Tol/);

  // Client event logic, feedback, and error handling
  assert.match(js, /new WeakMap\(\)/);
  assert.match(js, /clearTimeout\(/);
  assert.match(js, /btn\.classList\.add\('copied'\)/);
  assert.match(js, /codeEl\.textContent = 'Copied!'/);
  assert.match(js, /codeEl\.textContent = hex/);
  assert.match(js, /statusEl\.textContent = 'Copy failed'/);
  assert.match(js, /document\.getElementById\('themeToggle'\)/);
  assert.match(js, /navigator\.clipboard\.writeText/);
  assert.match(js, /data-canvas-set/);
});

test('dist/gallery/gallery.js handles rapid double-clicks without clobbering hex text or leaking timers', async () => {
  const js = readFileSync(galleryJsPath, 'utf8');
  const listeners = new Map();
  let nextTimerId = 1;
  const activeTimers = new Map();

  const codeEl = { textContent: '#4477AA' };
  const classes = new Set();
  const btn = {
    getAttribute: (attr) => (attr === 'data-copy-hex' ? '#4477AA' : null),
    querySelector: (sel) => (sel === 'code' ? codeEl : null),
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
    },
  };
  const statusEl = { textContent: '' };

  const fakeDocument = {
    documentElement: { dataset: {} },
    getElementById: (id) => (id === 'copyStatus' ? statusEl : null),
    querySelectorAll: () => [],
    addEventListener: (type, fn) => listeners.set(type, fn),
  };
  const fakeWindow = {
    matchMedia: () => ({ matches: false }),
  };
  const fakeNavigator = {
    clipboard: { writeText: async () => {} },
  };

  const fn = new Function(
    'document',
    'window',
    'navigator',
    'setTimeout',
    'clearTimeout',
    js,
  );
  fn(
    fakeDocument,
    fakeWindow,
    fakeNavigator,
    (cb) => {
      const id = nextTimerId++;
      activeTimers.set(id, cb);
      return id;
    },
    (id) => {
      activeTimers.delete(id);
    },
  );

  const clickHandler = listeners.get('click');
  assert.equal(typeof clickHandler, 'function');

  // First click
  await clickHandler({ target: { closest: () => btn } });
  assert.equal(codeEl.textContent, 'Copied!');
  assert.ok(classes.has('copied'));
  assert.equal(activeTimers.size, 1);

  // Rapid second click before first timer expires
  await clickHandler({ target: { closest: () => btn } });
  assert.equal(codeEl.textContent, 'Copied!');
  assert.ok(classes.has('copied'));
  assert.equal(activeTimers.size, 1, 'previous timer must be cleared so only one timer remains active');

  // Fire remaining timer
  const [remainingCb] = [...activeTimers.values()];
  remainingCb();
  assert.equal(codeEl.textContent, '#4477AA');
  assert.ok(!classes.has('copied'));
});

test('dist/gallery/CNAME exists and contains custom domain', () => {
  const cnamePath = join(root, 'dist', 'gallery', 'CNAME');
  const cname = readFileSync(cnamePath, 'utf8');
  assert.equal(cname, 'tol-palettes.kidthales.com\n');
});

test('dist/gallery/schema/scheme.schema.json exists, is byte-identical to schema/scheme.schema.json, and uses hosted $id', () => {
  const srcSchemaPath = join(root, 'schema', 'scheme.schema.json');
  const gallerySchemaPath = join(root, 'dist', 'gallery', 'schema', 'scheme.schema.json');
  assert.ok(existsSync(gallerySchemaPath), 'dist/gallery/schema/scheme.schema.json must exist');

  const srcBytes = readFileSync(srcSchemaPath);
  const galleryBytes = readFileSync(gallerySchemaPath);
  assert.ok(
    srcBytes.equals(galleryBytes),
    'dist/gallery/schema/scheme.schema.json must be byte-identical to schema/scheme.schema.json',
  );

  const parsed = JSON.parse(galleryBytes.toString('utf8'));
  assert.equal(parsed.$id, 'https://tol-palettes.kidthales.com/schema/scheme.schema.json');
});

test('gallery renders all 22 schemes with copyable hex buttons, contrast ratios and keyboard controls', () => {
  const html = readFileSync(galleryPath, 'utf8');
  const js = readFileSync(galleryJsPath, 'utf8');

  // Accessible theme toggle and aria-live copy status region
  assert.match(html, /id="themeToggle"/);
  assert.match(html, /data-canvas-set="light"/);
  assert.match(html, /data-canvas-set="neutral"/);
  assert.match(html, /data-canvas-set="dark"/);
  assert.match(html, /role="status"\s+aria-live="polite"/);

  // Single-quote XSS escaping
  assert.equal(escapeHtml("Paul Tol's"), 'Paul Tol&#39;s');
  assert.equal(
    escapeHtml('<script>"foo" & \'bar\'</script>'),
    '&lt;script&gt;&quot;foo&quot; &amp; &#39;bar&#39;&lt;/script&gt;',
  );

  // Visual copy feedback and modern sr-status clip-path
  assert.match(html, /\.copy-btn\.copied/);
  assert.match(js, /btn\.classList\.add\('copied'\)/);
  assert.match(js, /codeEl\.textContent = 'Copied!'/);
  assert.match(html, /clip-path:\s*inset\(50%\)/);

  for (const s of schemes) {
    assert.match(html, new RegExp(`id="scheme-${s.id}"`));
    assert.match(html, new RegExp(`href="#scheme-${s.id}"`));

    for (const c of [...s.colors, ...(s.extras ?? [])]) {
      assert.match(html, new RegExp(`data-copy-hex="${c.hex}"`));
      const vsWhite = contrastRatio(c.hex, '#FFFFFF').toFixed(2);
      const vsBlack = contrastRatio(c.hex, '#000000').toFixed(2);
      assert.ok(html.includes(`${vsWhite}:1`), `missing contrast vs white ${vsWhite}:1 for ${s.id} ${c.hex}`);
      assert.ok(html.includes(`${vsBlack}:1`), `missing contrast vs black ${vsBlack}:1 for ${s.id} ${c.hex}`);
    }
    if (s.bad) {
      assert.match(html, new RegExp(`data-copy-hex="${s.bad}"`));
    }
    if (s.lutBad) {
      for (const [n, hex] of Object.entries(s.lutBad)) {
        assert.match(html, new RegExp(`--tol-${s.id}-n${n}-bad`));
        assert.match(html, new RegExp(`data-copy-hex="${hex}"`));
      }
    }
    if (s.discreteIndexes) {
      s.discreteIndexes.forEach((idx, k) => {
        assert.match(html, new RegExp(`--tol-${s.id}-discrete-${k}`));
        assert.match(html, new RegExp(`data-copy-hex="${s.colors[idx].hex}"`));
      });
    }
    if (s.subranges) {
      for (const sr of s.subranges) {
        assert.match(html, new RegExp(`${sr.id}`));
        assert.match(html, new RegExp(`--tol-${s.id}-${sr.id}-gradient`));
        if (sr.bad) {
          assert.match(html, new RegExp(`--tol-${s.id}-${sr.id}-bad`));
          assert.match(html, new RegExp(`data-copy-hex="${sr.bad}"`));
        }
      }
    }
  }

  // Every colour in the 'dark' scheme must have contrast >= 4.5 against white (#FFFFFF)
  const dark = schemes.find((s) => s.id === 'dark');
  for (const c of dark.colors) {
    assert.ok(contrastRatio(c.hex, '#FFFFFF') >= 4.5, `dark scheme ${c.hex} contrast < 4.5 vs white`);
  }
});

test('canvas preview theme tokens and button contrast ratios meet WCAG AAA without masking swatches', () => {
  const html = readFileSync(galleryPath, 'utf8');

  // Swatch chips must not have destructive linear gradients that mask colors
  assert.doesNotMatch(html, /\.swatch-chip\s*\{[^}]*background-image/);
  assert.doesNotMatch(html, /\[data-canvas=[^\]]+\]\s*\.swatch-chip/);

  // Scoped --canvas-* tokens defined on :root and canvas modes
  assert.match(html, /--canvas-bg:\s*var\(--bg\);/);
  assert.match(html, /--canvas-card-bg:\s*var\(--bg\);/);
  assert.match(html, /--canvas-fg:\s*var\(--fg\);/);
  assert.match(html, /--canvas-muted:\s*var\(--muted\);/);
  assert.match(html, /--canvas-border:\s*var\(--border\);/);

  assert.match(html, /:root\[data-canvas='light'\]\s*\{[^}]*--canvas-bg:\s*#FFFFFF/);
  assert.match(html, /:root\[data-canvas='neutral'\]\s*\{[^}]*--canvas-bg:\s*#888888/);
  assert.match(html, /:root\[data-canvas='dark'\]\s*\{[^}]*--canvas-bg:\s*#111111/);

  // Active canvas toggle button contrast must be >= 7:1 (WCAG AAA)
  assert.match(
    html,
    /\.canvas-btn\[aria-pressed='true'\]\s*\{[^}]*background:\s*var\(--fg\);[^}]*color:\s*var\(--bg\);[^}]*border-color:\s*var\(--fg\);[^}]*font-weight:\s*700;/,
  );

  // Light mode active button: #000000 on #FFFFFF (21:1 >= 7:1)
  assert.ok(contrastRatio('#000000', '#FFFFFF') >= 7.0);

  // Dark mode active button: #FFFFFF on #000000 (21:1 >= 7:1)
  assert.ok(contrastRatio('#FFFFFF', '#000000') >= 7.0);

  // Canvas text contrast: Light canvas (21:1)
  assert.ok(contrastRatio('#000000', '#FFFFFF') >= 7.0);
  // Dark canvas (18.45:1)
  assert.ok(contrastRatio('#FFFFFF', '#111111') >= 7.0);
  // Neutral canvas (5.92:1 >= 4.5:1 WCAG AA)
  assert.ok(contrastRatio('#000000', '#888888') >= 4.5);
  // Neutral canvas muted (5.20:1 >= 4.5:1 WCAG AA)
  assert.ok(contrastRatio('#111111', '#888888') >= 4.5);

  // Scheme cards and swatch cards must use canvas tokens
  assert.match(html, /\.scheme-card\s*\{[^}]*background:\s*var\(--canvas-bg\);/);
  assert.match(html, /\.scheme-card\s*\{[^}]*color:\s*var\(--canvas-fg\);/);
  assert.match(html, /\.scheme-card\s*\{[^}]*border:\s*1px solid var\(--canvas-border\);/);
  assert.match(html, /\.swatch-card\s*\{[^}]*background:\s*var\(--canvas-card-bg\);/);
  assert.match(html, /\.swatch-card\s*\{[^}]*color:\s*var\(--canvas-fg\);/);
  assert.match(html, /\.swatch-card\s*\{[^}]*border:\s*1px solid var\(--canvas-border\);/);
  assert.match(html, /\.swatch-chip\s*\{[^}]*border-block-end:\s*1px solid var\(--canvas-border\);/);
});

test('generateGallery writes isolated outDir, purges stale schema files, and enforces path-jail boundaries', () => {
  const tempOut = mkdtempSync(join(tmpdir(), 'tol_gallery_test_'));
  try {
    const staleSchemaDir = join(tempOut, 'gallery', 'schema');
    mkdirSync(staleSchemaDir, { recursive: true });
    const staleRootFile = join(tempOut, 'gallery', 'stale.txt');
    const staleSchemaFile = join(staleSchemaDir, 'stale.json');
    writeFileSync(staleRootFile, 'stale', 'utf8');
    writeFileSync(staleSchemaFile, '{}', 'utf8');

    const { galleryDir } = generateGallery({ outDir: tempOut, allowedRoot: tmpdir() });

    assert.ok(!existsSync(staleRootFile), 'Stale file in gallery/ must be removed on regeneration');
    assert.ok(!existsSync(staleSchemaFile), 'Stale file in gallery/schema/ must be removed on regeneration');
    assert.ok(existsSync(join(galleryDir, 'index.html')), 'index.html must be generated');
    assert.ok(existsSync(join(galleryDir, 'gallery.js')), 'gallery.js must be generated');
    assert.ok(existsSync(join(galleryDir, 'CNAME')), 'CNAME must be generated');

    const srcSchema = readFileSync(join(root, 'schema', 'scheme.schema.json'));
    const generatedSchema = readFileSync(join(galleryDir, 'schema', 'scheme.schema.json'));
    assert.ok(srcSchema.equals(generatedSchema), 'Generated gallery schema must be byte-identical to source schema');
  } finally {
    rmSync(tempOut, { recursive: true, force: true });
  }

  assert.throws(
    () => generateGallery({ outDir: tmpdir() }),
    /refusing to write outside allowed jail boundary/,
  );
  assert.throws(
    () => generateGallery({ outDir: join(root, 'schema') }),
    /refusing to write to protected path/,
  );
  assert.throws(
    () => generateGallery({ outDir: '' }),
    /Invalid outDir/,
  );
});
