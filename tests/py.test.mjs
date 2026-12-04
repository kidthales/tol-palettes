import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSchemes } from '../tools/validate.mjs';
import { generatePyModule } from '../tools/generate-py.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pyPath = join(root, 'dist', 'py', 'tol_palettes.py');

function runPython(code, args = []) {
  try {
    return execFileSync('python3', ['-c', code, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (err) {
    const isWindowsShimOrNotFound =
      err.code === 'ENOENT' ||
      err.status === 9009 ||
      (typeof err.stderr === 'string' && err.stderr.includes('Python was not found'));

    if (isWindowsShimOrNotFound) {
      try {
        return execFileSync('python', ['-c', code, ...args], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (innerErr) {
        const details = innerErr.stderr || innerErr.stdout || innerErr.message;
        throw new Error(`Python execution failed with 'python':\n${details}`);
      }
    }
    const details = err.stderr || err.stdout || err.message;
    throw new Error(`Python execution failed with 'python3':\n${details}`);
  }
}

// Pinned official values from tol_colors.py 2022.10 (test fixture only)
const OFFICIAL_CSETS = {
  bright: {
    fields: ['blue', 'red', 'green', 'yellow', 'cyan', 'purple', 'grey', 'black'],
    hex: ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB', '#000000'],
  },
  'high-contrast': {
    fields: ['blue', 'yellow', 'red', 'black'],
    hex: ['#004488', '#DDAA33', '#BB5566', '#000000'],
  },
  vibrant: {
    fields: ['orange', 'blue', 'cyan', 'magenta', 'red', 'teal', 'grey', 'black'],
    hex: ['#EE7733', '#0077BB', '#33BBEE', '#EE3377', '#CC3311', '#009988', '#BBBBBB', '#000000'],
  },
  muted: {
    fields: ['rose', 'indigo', 'sand', 'green', 'cyan', 'wine', 'teal', 'olive', 'purple', 'pale_grey', 'black'],
    hex: ['#CC6677', '#332288', '#DDCC77', '#117733', '#88CCEE', '#882255', '#44AA99', '#999933', '#AA4499', '#DDDDDD', '#000000'],
  },
  'medium-contrast': {
    fields: ['light_blue', 'dark_blue', 'light_yellow', 'dark_red', 'dark_yellow', 'light_red', 'black'],
    hex: ['#6699CC', '#004488', '#EECC66', '#994455', '#997700', '#EE99AA', '#000000'],
  },
  light: {
    fields: ['light_blue', 'orange', 'light_yellow', 'pink', 'light_cyan', 'mint', 'pear', 'olive', 'pale_grey', 'black'],
    hex: ['#77AADD', '#EE8866', '#EEDD88', '#FFAABB', '#99DDFF', '#44BB99', '#BBCC33', '#AAAA00', '#DDDDDD', '#000000'],
  },
};

const OFFICIAL_CMAPS = {
  sunset: {
    colors: ['#364B9A', '#4A7BB7', '#6EA6CD', '#98CAE1', '#C2E4EF', '#EAECCC', '#FEDA8B', '#FDB366', '#F67E4B', '#DD3D2D', '#A50026'],
    bad: '#FFFFFF',
    mode: 'linear',
  },
  sunset_discrete: {
    colors: ['#364B9A', '#4A7BB7', '#6EA6CD', '#98CAE1', '#C2E4EF', '#EAECCC', '#FEDA8B', '#FDB366', '#F67E4B', '#DD3D2D', '#A50026'],
    bad: '#FFFFFF',
    mode: 'discrete',
  },
  nightfall: {
    colors: ['#125A56', '#00767B', '#238F9D', '#42A7C6', '#60BCE9', '#9DCCEF', '#C6DBED', '#DEE6E7', '#ECEADA', '#F0E6B2', '#F9D576', '#FFB954', '#FD9A44', '#F57634', '#E94C1F', '#D11807', '#A01813'],
    bad: '#FFFFFF',
    mode: 'linear',
  },
  nightfall_discrete: {
    colors: ['#125A56', '#238F9D', '#60BCE9', '#C6DBED', '#ECEADA', '#F9D576', '#FD9A44', '#E94C1F', '#A01813'],
    bad: '#FFFFFF',
    mode: 'discrete',
  },
  BuRd: {
    colors: ['#2166AC', '#4393C3', '#92C5DE', '#D1E5F0', '#F7F7F7', '#FDDBC7', '#F4A582', '#D6604D', '#B2182B'],
    bad: '#FFEE99',
    mode: 'linear',
  },
  BuRd_discrete: {
    colors: ['#2166AC', '#4393C3', '#92C5DE', '#D1E5F0', '#F7F7F7', '#FDDBC7', '#F4A582', '#D6604D', '#B2182B'],
    bad: '#FFEE99',
    mode: 'discrete',
  },
  PRGn: {
    colors: ['#762A83', '#9970AB', '#C2A5CF', '#E7D4E8', '#F7F7F7', '#D9F0D3', '#ACD39E', '#5AAE61', '#1B7837'],
    bad: '#FFEE99',
    mode: 'linear',
  },
  PRGn_discrete: {
    colors: ['#762A83', '#9970AB', '#C2A5CF', '#E7D4E8', '#F7F7F7', '#D9F0D3', '#ACD39E', '#5AAE61', '#1B7837'],
    bad: '#FFEE99',
    mode: 'discrete',
  },
  YlOrBr: {
    colors: ['#FFFFE5', '#FFF7BC', '#FEE391', '#FEC44F', '#FB9A29', '#EC7014', '#CC4C02', '#993404', '#662506'],
    bad: '#888888',
    mode: 'linear',
  },
  YlOrBr_discrete: {
    colors: ['#FFFFE5', '#FFF7BC', '#FEE391', '#FEC44F', '#FB9A29', '#EC7014', '#CC4C02', '#993404', '#662506'],
    bad: '#888888',
    mode: 'discrete',
  },
  WhOrBr: {
    colors: ['#FFFFFF', '#FFF7BC', '#FEE391', '#FEC44F', '#FB9A29', '#EC7014', '#CC4C02', '#993404', '#662506'],
    bad: '#888888',
    mode: 'linear',
  },
  iridescent: {
    colors: ['#FEFBE9', '#FCF7D5', '#F5F3C1', '#EAF0B5', '#DDECBF', '#D0E7CA', '#C2E3D2', '#B5DDD8', '#A8D8DC', '#9BD2E1', '#8DCBE4', '#81C4E7', '#7BBCE7', '#7EB2E4', '#88A5DD', '#9398D2', '#9B8AC4', '#9D7DB2', '#9A709E', '#906388', '#805770', '#684957', '#46353A'],
    bad: '#999999',
    mode: 'linear',
  },
  rainbow_PuRd: {
    colors: ['#6F4C9B', '#6059A9', '#5568B8', '#4E79C5', '#4D8AC6', '#4E96BC', '#549EB3', '#59A5A9', '#60AB9E', '#69B190', '#77B77D', '#8CBC68', '#A6BE54', '#BEBC48', '#D1B541', '#DDAA3C', '#E49C39', '#E78C35', '#E67932', '#E4632D', '#DF4828', '#DA2222'],
    bad: '#FFFFFF',
    mode: 'linear',
  },
  rainbow_PuBr: {
    colors: ['#6F4C9B', '#6059A9', '#5568B8', '#4E79C5', '#4D8AC6', '#4E96BC', '#549EB3', '#59A5A9', '#60AB9E', '#69B190', '#77B77D', '#8CBC68', '#A6BE54', '#BEBC48', '#D1B541', '#DDAA3C', '#E49C39', '#E78C35', '#E67932', '#E4632D', '#DF4828', '#DA2222', '#B8221E', '#95211B', '#721E17', '#521A13'],
    bad: '#FFFFFF',
    mode: 'linear',
  },
  rainbow_WhRd: {
    colors: ['#E8ECFB', '#DDD8EF', '#D1C1E1', '#C3A8D1', '#B58FC2', '#A778B4', '#9B62A7', '#8C4E99', '#6F4C9B', '#6059A9', '#5568B8', '#4E79C5', '#4D8AC6', '#4E96BC', '#549EB3', '#59A5A9', '#60AB9E', '#69B190', '#77B77D', '#8CBC68', '#A6BE54', '#BEBC48', '#D1B541', '#DDAA3C', '#E49C39', '#E78C35', '#E67932', '#E4632D', '#DF4828', '#DA2222'],
    bad: '#666666',
    mode: 'linear',
  },
  rainbow_WhBr: {
    colors: ['#E8ECFB', '#DDD8EF', '#D1C1E1', '#C3A8D1', '#B58FC2', '#A778B4', '#9B62A7', '#8C4E99', '#6F4C9B', '#6059A9', '#5568B8', '#4E79C5', '#4D8AC6', '#4E96BC', '#549EB3', '#59A5A9', '#60AB9E', '#69B190', '#77B77D', '#8CBC68', '#A6BE54', '#BEBC48', '#D1B541', '#DDAA3C', '#E49C39', '#E78C35', '#E67932', '#E4632D', '#DF4828', '#DA2222', '#B8221E', '#95211B', '#721E17', '#521A13'],
    bad: '#666666',
    mode: 'linear',
  },
};

test('dist/py/tol_palettes.py is deterministic and carries the BSD notice and attribution header', () => {
  const text = readFileSync(pyPath, 'utf8');
  assert.equal(text, generatePyModule());
  assert.match(text, /Copyright \(c\) 2022, Paul Tol/);
  assert.match(text, /3-Clause BSD Notice/);
  assert.match(text, /not affiliated with or endorsed by Paul Tol/);
});

test('dist/py/tol_palettes.py executes in Python and matches official tol_colors.py values + site-only schemes', () => {
  const pyCheck = `
import json, sys
sys.path.insert(0, sys.argv[1])
import tol_palettes as tp

out = {
  "official_cset_names": list(tp.tol_cset()),
  "csets": {},
  "unnamed_csets": {},
  "official_cmap_names": list(tp.tol_cmap()),
  "cmaps": {},
  "rainbow_discrete": {},
  "rainbow_discrete_default": list(tp.tol_cmap_colors("rainbow_discrete")[0]),
  "schemes_count": len(tp.SCHEMES),
}

for name in tp.OFFICIAL_CSET_NAMES:
  cset = tp.tol_cset(name)
  out["csets"][name] = {"fields": list(cset._fields), "hex": list(cset)}

for name in ("dark", "pale", "groundcover"):
  out["unnamed_csets"][name] = list(tp.tol_cset(name))

for name in tp.CMAP_NAMES:
  if name == "rainbow_discrete":
    continue
  clrs, bad, mode = tp.tol_cmap_colors(name)
  out["cmaps"][name] = {"colors": list(clrs), "bad": bad, "mode": mode}

max_lut = len(tp._RAINBOW_DISCRETE_LUT)
for lut in range(1, max_lut + 1):
  clrs, bad, mode = tp.tol_cmap_colors("rainbow_discrete", lut=lut)
  out["rainbow_discrete"][str(lut)] = {"colors": list(clrs), "bad": bad, "mode": mode}

print(json.dumps(out))
`;

  const stdout = runPython(pyCheck, [join(root, 'dist', 'py')]);
  const result = JSON.parse(stdout);

  assert.equal(result.schemes_count, 22);
  assert.deepEqual(result.official_cset_names, Object.keys(OFFICIAL_CSETS));

  for (const [name, expected] of Object.entries(OFFICIAL_CSETS)) {
    assert.deepEqual(result.csets[name], expected, `cset mismatch for ${name}`);
  }

  for (const [name, expected] of Object.entries(OFFICIAL_CMAPS)) {
    assert.deepEqual(result.cmaps[name], expected, `cmap mismatch for ${name}`);
  }

  // Verify rainbow_discrete across all lengths and default (22)
  const rdScheme = loadSchemes().find((s) => s.data.id === 'rainbow-discrete').data;
  const maxLut = rdScheme.lut.length;
  for (let n = 1; n <= maxLut; n++) {
    const expectedColors = rdScheme.lut[n - 1].map((i) => rdScheme.colors[i].hex);
    const expectedBad = n === 23 ? '#777777' : '#FFFFFF';
    assert.deepEqual(result.rainbow_discrete[String(n)], {
      colors: expectedColors,
      bad: expectedBad,
      mode: 'discrete',
    });
  }
  assert.equal(result.rainbow_discrete_default.length, 22);

  // Verify site-only schemes are present and unnamed
  assert.equal(result.unnamed_csets.dark.length, 11);
  assert.equal(result.unnamed_csets.pale.length, 7);
  assert.equal(result.unnamed_csets.groundcover.length, 14);
  assert.equal(result.cmaps.incandescent.colors.length, 11);
  assert.equal(result.cmaps.banded_12.colors.length, 12);
  assert.equal(result.cmaps.banded_16.colors.length, 16);
  assert.equal(result.cmaps.banded_20.colors.length, 20);
});

test('tol_cmap() and discretemap() execute against real matplotlib across all 22 schemes with RGBA stop sampling, bad colors, and ValueError negative cases', () => {
  const pyScript = `
import sys
import numpy as np
sys.path.insert(0, sys.argv[1])
import tol_palettes as tp
from matplotlib.colors import to_rgba

# 1. Execute tol_cmap() across all CMAP_NAMES (continuous and discrete)
for name in tp.CMAP_NAMES:
    if name == 'rainbow_discrete':
        continue
    clrs, bad, mode = tp.tol_cmap_colors(name)
    cmap = tp.tol_cmap(name)
    bad_rgba = cmap.get_bad()
    expected_bad = to_rgba(bad)
    assert np.allclose(bad_rgba, expected_bad), f"{name}: bad color mismatch"

    # Sample stops at endpoints and intermediate positions
    s0 = cmap(0.0)
    s1 = cmap(1.0)
    smid = cmap(0.5)
    assert len(s0) == 4 and len(s1) == 4 and len(smid) == 4
    for stop_rgba in (s0, s1, smid):
        assert all(0.0 <= c <= 1.0 for c in stop_rgba)

# 2. Execute discretemap() directly for discrete schemes and assert stop sampling
discrete_names = [name for name in tp.CMAP_NAMES if name.endswith('_discrete') or name.startswith('banded_')]
for name in discrete_names:
    clrs, bad, mode = tp.tol_cmap_colors(name)
    cmap = tp.discretemap(name, clrs)
    cmap.set_bad(bad)
    assert np.allclose(cmap.get_bad(), to_rgba(bad)), f"{name}: discretemap bad mismatch"
    k = len(clrs)
    for i in range(k):
        t = (i + 0.5) / k
        sample_rgba = cmap(t)
        expected_rgba = to_rgba(clrs[i])
        assert np.allclose(sample_rgba[:3], expected_rgba[:3], atol=1e-3), f"{name}: discretemap stop {i} mismatch"

# 3. Execute tol_cmap('rainbow_discrete', lut=1..max_lut) and assert sampling and bad colors
max_lut = len(tp._RAINBOW_DISCRETE_LUT)
for lut in range(1, max_lut + 1):
    clrs, bad, mode = tp.tol_cmap_colors('rainbow_discrete', lut=lut)
    cmap = tp.tol_cmap('rainbow_discrete', lut=lut)
    expected_bad = to_rgba(bad)
    assert np.allclose(cmap.get_bad(), expected_bad), f"rainbow_discrete lut={lut} bad mismatch"
    k = len(clrs)
    for i in range(k):
        t = (i + 0.5) / k
        sample_rgba = cmap(t)
        expected_rgba = to_rgba(clrs[i])
        assert np.allclose(sample_rgba[:3], expected_rgba[:3], atol=1e-3), f"rainbow_discrete lut={lut} stop {i} mismatch"

# 4. Negative test cases: ValueError for unknown colorset and colormap
try:
    tp.tol_cset('invalid_colorset_name')
    assert False, "Expected ValueError for unknown colorset"
except ValueError:
    pass

try:
    tp.tol_cmap('invalid_colormap_name')
    assert False, "Expected ValueError for unknown colormap"
except ValueError:
    pass

try:
    tp.tol_cmap_colors('invalid_colormap_name')
    assert False, "Expected ValueError for unknown colormap in tol_cmap_colors"
except ValueError:
    pass

# 5. Parity check: Verify all 22 schemes are covered
all_ids = set(tp.SCHEMES.keys())
covered = set()
for c in tp.CSET_NAMES:
    covered.add(c.replace('_', '-').lower())
for m in tp.CMAP_NAMES:
    if m == 'rainbow_discrete':
        covered.add('rainbow-discrete')
        continue
    base = m.replace('_discrete', '').replace('_', '-').lower()
    if base.startswith('rainbow-'):
        covered.add('rainbow-smooth')
    else:
        covered.add(base)
assert len(all_ids - covered) == 0, f"Uncovered schemes: {all_ids - covered}"

print("OK")
`;

  const stdout = runPython(pyScript, [join(root, 'dist', 'py')]);
  assert.equal(stdout.trim(), 'OK');
});

test('tol_palettes.py exports PEP 440 __version__ and registers it in __all__', () => {
  const content = readFileSync(pyPath, 'utf8');
  const pyToml = readFileSync(join(root, 'pyproject.toml'), 'utf8');
  const pyMatch = pyToml.match(/^version\s*=\s*["']([^"']+)["']/m);
  assert.ok(pyMatch, 'pyproject.toml must define version');
  const expectedPep440 = pyMatch[1];
  const escapedPep440 = expectedPep440.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  assert.match(content, new RegExp(`^__version__\\s*=\\s*['"]${escapedPep440}['"]`, 'm'));
  assert.match(content, /'__version__'/);

  const pyScript = `
import sys
from pathlib import Path
sys.path.insert(0, str(Path(sys.argv[1]).parent))
import tol_palettes as tp

assert hasattr(tp, '__version__'), "tol_palettes must export __version__"
assert tp.__version__ == '${expectedPep440}', f"Version mismatch: {tp.__version__} != ${expectedPep440}"
assert '__version__' in tp.__all__, "__version__ must be listed in __all__"
print("OK")
`;
  const stdout = runPython(pyScript, [pyPath]);
  assert.equal(stdout.trim(), 'OK');
});

test('generatePyModule validates version option strictly and fails closed on invalid formats or injections', () => {
  // Valid SemVer mapping to PEP 440
  const pySemver = generatePyModule(undefined, { version: '1.2.3-alpha.4' });
  assert.match(pySemver, /^__version__\s*=\s*'1\.2\.3a4'/m);

  // Valid PEP 440 directly
  const pyPep = generatePyModule(undefined, { version: '2.0.0rc1' });
  assert.match(pyPep, /^__version__\s*=\s*'2\.0\.0rc1'/m);

  // Fail-closed rejection of non-string
  assert.throws(() => generatePyModule(undefined, { version: 123 }), /must be a string/);
  assert.throws(() => generatePyModule(undefined, { version: {} }), /must be a string/);

  // Fail-closed rejection of injections and invalid formats
  assert.throws(() => generatePyModule(undefined, { version: "1.0.0'\nimport os" }), /Invalid version option/);
  assert.throws(() => generatePyModule(undefined, { version: '1.0.0-invalid' }), /Invalid version option/);
  assert.throws(() => generatePyModule(undefined, { version: 'v1.0.0' }), /Invalid version option/);
  assert.throws(() => generatePyModule(undefined, { version: '' }), /Invalid version option/);
});

test('SCHEMES and internal mappings use MappingProxyType and pre-defined namedtuples are pickle-safe singletons', () => {
  const pyScript = `
import pickle, sys
from operator import setitem
from types import MappingProxyType
sys.path.insert(0, sys.argv[1])
import tol_palettes as tp

def assert_immutable(fn):
    try:
        fn()
    except TypeError:
        return
    raise AssertionError("Expected TypeError on mutation")

# 1. MappingProxyType and tuple immutability for SCHEMES, nested fields, and internal dicts
assert isinstance(tp.SCHEMES, MappingProxyType)
for sid, scheme in tp.SCHEMES.items():
    assert isinstance(scheme, MappingProxyType), f"SCHEMES[{sid!r}] must be MappingProxyType"
    assert_immutable(lambda s=scheme: setitem(s, 'id', 'mutated'))
    assert isinstance(scheme['colors'], tuple), f"SCHEMES[{sid!r}]['colors'] must be tuple"
    assert all(isinstance(c, str) for c in scheme['colors'])
    assert_immutable(lambda s=scheme: setitem(s['colors'], 0, '#000000'))
    if 'extras' in scheme:
        assert isinstance(scheme['extras'], tuple), f"SCHEMES[{sid!r}]['extras'] must be tuple"
        assert all(isinstance(c, str) for c in scheme['extras'])
        assert_immutable(lambda s=scheme: setitem(s['extras'], 0, '#000000'))

assert_immutable(lambda: setitem(tp.SCHEMES, 'new_scheme', {}))

assert isinstance(tp._NAMED_CSETS, MappingProxyType)
assert_immutable(lambda: setitem(tp._NAMED_CSETS, 'new', ()))
assert isinstance(tp._UNNAMED_CSETS, MappingProxyType)
assert_immutable(lambda: setitem(tp._UNNAMED_CSETS, 'new', ()))
for uname, uvals in tp._UNNAMED_CSETS.items():
    assert isinstance(uvals, tuple), f"_UNNAMED_CSETS[{uname!r}] must be tuple"
    assert_immutable(lambda u=uvals: setitem(u, 0, '#000000'))

assert isinstance(tp._CMAPS, MappingProxyType)
assert_immutable(lambda: setitem(tp._CMAPS, 'new', {}))
for cname, centry in tp._CMAPS.items():
    assert isinstance(centry, MappingProxyType), f"_CMAPS[{cname!r}] must be MappingProxyType"
    assert_immutable(lambda c=centry: setitem(c, 'bad', '#000000'))
    assert isinstance(centry['colors'], tuple), f"_CMAPS[{cname!r}]['colors'] must be tuple"
    assert_immutable(lambda c=centry: setitem(c['colors'], 0, '#000000'))

assert isinstance(tp._RAINBOW_DISCRETE_BAD, MappingProxyType)
assert_immutable(lambda: setitem(tp._RAINBOW_DISCRETE_BAD, 'new', '#000000'))
assert isinstance(tp._RAINBOW_DISCRETE_LUT, tuple)
assert all(isinstance(row, tuple) and all(isinstance(idx, int) for idx in row) for row in tp._RAINBOW_DISCRETE_LUT)

# 2. Pre-defined module-level namedtuple classes, zero per-call allocation, and pickle round-trip
expected_classes = {
    'bright': 'BrightCset',
    'high-contrast': 'HighContrastCset',
    'vibrant': 'VibrantCset',
    'muted': 'MutedCset',
    'medium-contrast': 'MediumContrastCset',
    'light': 'LightCset',
}
for name, cls_name in expected_classes.items():
    cls = getattr(tp, cls_name)
    first = tp.tol_cset(name)
    second = tp.tol_cset(name)
    assert type(first) is cls, f"{name} type mismatch: {type(first)} != {cls}"
    assert first is second, f"tol_cset({name!r}) must return pre-defined singleton without per-call allocation"
    for proto in range(pickle.HIGHEST_PROTOCOL + 1):
        roundtrip = pickle.loads(pickle.dumps(first, protocol=proto))
        assert roundtrip == first and type(roundtrip) is cls

print("OK")
`;
  const stdout = runPython(pyScript, [join(root, 'dist', 'py')]);
  assert.equal(stdout.trim(), 'OK');
});

test('tol_cmap_colors() and tol_cmap() enforce strict TypeError and ValueError lut guards', () => {
  const pyScript = `
import sys
sys.path.insert(0, sys.argv[1])
import tol_palettes as tp

class IntSubclass(int):
    pass

def assert_raises(exc_type, fn, *args, **kwargs):
    try:
        fn(*args, **kwargs)
    except exc_type:
        return
    raise AssertionError(f"Expected {exc_type.__name__} for {fn.__name__}{args!r} {kwargs!r}")

for fn in (tp.tol_cmap_colors, tp.tol_cmap):
    # bool / int-subclass / non-int lut -> TypeError (including on rainbow_discrete, non-LUT cmaps, and None)
    for bad_type_lut in (True, False, IntSubclass(5), 3.5, '5', [], {}):
        assert_raises(TypeError, fn, 'rainbow_discrete', lut=bad_type_lut)
        assert_raises(TypeError, fn, 'rainbow-discrete', lut=bad_type_lut)
        assert_raises(TypeError, fn, 'sunset', lut=bad_type_lut)
        assert_raises(TypeError, fn, None, lut=bad_type_lut)

    # Out-of-range int lut on rainbow_discrete -> ValueError
    for bad_range_lut in (-5, 0, 24, 999):
        assert_raises(ValueError, fn, 'rainbow_discrete', lut=bad_range_lut)
        assert_raises(ValueError, fn, 'rainbow-discrete', lut=bad_range_lut)

    # Non-None int lut on non-LUT colormaps or None -> ValueError
    for non_lut_cmap in ('sunset', 'sunset_discrete', 'BuRd', 'banded_12', 'incandescent', None):
        assert_raises(ValueError, fn, non_lut_cmap, lut=5)
        assert_raises(ValueError, fn, non_lut_cmap, lut=22)

# Valid boundary calls remain intact
assert len(tp.tol_cmap_colors('rainbow_discrete', lut=1)[0]) == 1
assert len(tp.tol_cmap_colors('rainbow_discrete', lut=23)[0]) == 23
assert len(tp.tol_cmap_colors('rainbow_discrete', lut=None)[0]) == 22
assert tp.tol_cmap_colors(None) == tp.OFFICIAL_CMAP_NAMES
assert tp.tol_cmap(None) == tp.OFFICIAL_CMAP_NAMES
print("OK")
`;
  const stdout = runPython(pyScript, [join(root, 'dist', 'py')]);
  assert.equal(stdout.trim(), 'OK');
});

test('pyproject.toml requires Python >=3.11 and built wheel contains PEP 561 tol_palettes/__init__.py and tol_palettes/py.typed', (t) => {
  const pyToml = readFileSync(join(root, 'pyproject.toml'), 'utf8');
  assert.match(pyToml, /^requires-python\s*=\s*["']>=3\.11["']/m);
  for (const ver of ['3.11', '3.12', '3.13', '3.14']) {
    assert.match(pyToml, new RegExp(`Programming Language :: Python :: ${ver.replace('.', '\\.')}`));
  }
  assert.doesNotMatch(pyToml, /Programming Language :: Python :: 3\.(?:9|10)\b/);

  try {
    runPython('import build, hatchling');
  } catch (err) {
    if (process.env.GITHUB_ACTIONS) {
      throw err;
    }
    t.skip('Python build and/or hatchling modules are not installed in this environment; skipping wheel build verification.');
    return;
  }

  const tmpOut = mkdtempSync(join(tmpdir(), 'tol-py-wheel-'));
  try {
    const pyScript = `
import subprocess, sys, zipfile
from pathlib import Path

root = Path(sys.argv[1])
out_dir = Path(sys.argv[2])

build_res = subprocess.run(
    [sys.executable, '-m', 'build', '--wheel', '--no-isolation', '--outdir', str(out_dir)],
    cwd=str(root),
    capture_output=True,
    text=True,
)
if build_res.returncode != 0:
    sys.stderr.write(
        f"python -m build failed with exit code {build_res.returncode}:\\n"
        f"stdout:\\n{build_res.stdout}\\nstderr:\\n{build_res.stderr}\\n"
    )
    sys.exit(build_res.returncode)

wheels = list(out_dir.glob('*.whl'))
assert len(wheels) == 1, f"Expected 1 wheel, got {wheels}"

with zipfile.ZipFile(wheels[0], 'r') as zf:
    names = set(zf.namelist())
    assert 'tol_palettes/__init__.py' in names, f"Missing tol_palettes/__init__.py in {names}"
    assert 'tol_palettes/py.typed' in names, f"Missing tol_palettes/py.typed in {names}"
    assert 'tol_palettes.py' not in names, "Unexpected flat tol_palettes.py in wheel"
    assert zf.read('tol_palettes/py.typed') == b'', "py.typed must be empty"
    assert zf.read('tol_palettes/__init__.py') == (root / 'dist' / 'py' / 'tol_palettes.py').read_bytes()

    metadata_names = [n for n in names if n.endswith('.dist-info/METADATA')]
    assert len(metadata_names) == 1, f"Expected 1 METADATA entry, got {metadata_names}"
    metadata = zf.read(metadata_names[0]).decode('utf-8')
    assert 'Requires-Python: >=3.11' in metadata, "Missing Requires-Python >=3.11 in METADATA"
    for ver in ('3.11', '3.12', '3.13', '3.14'):
        assert f'Classifier: Programming Language :: Python :: {ver}' in metadata, f"Missing Python {ver} classifier"
    assert 'Classifier: Programming Language :: Python :: 3.9' not in metadata
    assert 'Classifier: Programming Language :: Python :: 3.10' not in metadata

    extract_dir = out_dir / 'extracted'
    zf.extractall(extract_dir)

import_res = subprocess.run(
    [
        sys.executable,
        '-c',
        (
            'import os, sys; from types import MappingProxyType; '
            'sys.path.insert(0, sys.argv[1]); '
            'import tol_palettes as tp; '
            'assert os.path.basename(tp.__file__) == "__init__.py"; '
            'assert isinstance(tp.SCHEMES, MappingProxyType); '
            'assert len(tp.tol_cset("bright").blue) == 7'
        ),
        str(extract_dir),
    ],
    capture_output=True,
    text=True,
)
if import_res.returncode != 0:
    sys.stderr.write(
        f"Extracted wheel import check failed with exit code {import_res.returncode}:\\n"
        f"stdout:\\n{import_res.stdout}\\nstderr:\\n{import_res.stderr}\\n"
    )
    sys.exit(import_res.returncode)
print("OK")
`;
    const stdout = runPython(pyScript, [root, tmpOut]);
    assert.equal(stdout.trim(), 'OK');
  } finally {
    rmSync(tmpOut, { recursive: true, force: true });
  }
});
