// Generates dist/py/tol_palettes.py from data/schemes/*.json.
// Provides pure-Python access to all 22 schemes plus matplotlib-compatible
// tol_cset() and tol_cmap() functions (matplotlib imported lazily on demand).
import { mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSchemes } from './validate.mjs';
import { parseCliOutDir, resolveOutDir } from './path-jail.mjs';
import { semverToPep440, SEMVER_REGEX, PEP440_REGEX } from './sync-version.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const PY_HEADER = `"""
Paul Tol colour schemes — generated from data/schemes/*.json by tools/generate-py.mjs.
Do not edit by hand.

Sources:
- Paul Tol's Notes: https://sronpersonalpages.nl/~pault/
- Official Python module tol_colors.py (version 2022.10):
  https://sronpersonalpages.nl/~pault/data/tol_colors.py

Independent project: not affiliated with or endorsed by Paul Tol.
Policy: colour values only; colour names are present only where tol_colors.py provides them.

3-Clause BSD Notice for values and colormap structure derived from tol_colors.py:
Copyright (c) 2022, Paul Tol. All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:
1. Redistributions of source code must retain the above copyright notice, this
   list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.
3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software without
   specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
"""
`;

function pyRepr(val, indent = 0, opts = {}) {
  const { wrapMapping = false } = opts;
  const pad = ' '.repeat(indent);
  const innerPad = ' '.repeat(indent + 4);
  if (val === null || val === undefined) return 'None';
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (typeof val === 'number') return String(val);
  if (typeof val === 'string') return `'${val.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  if (Array.isArray(val)) {
    if (val.length === 0) return '()';
    const allPrimitive = val.every((x) => typeof x !== 'object' || x === null);
    if (allPrimitive && val.length <= 12) {
      return `(${val.map((x) => pyRepr(x, 0, opts)).join(', ')}${val.length === 1 ? ',' : ''})`;
    }
    const items = val.map((x) => `${innerPad}${pyRepr(x, indent + 4, opts)},`);
    return `(\n${items.join('\n')}\n${pad})`;
  }
  if (typeof val === 'object') {
    const keys = Object.keys(val);
    if (keys.length === 0) return wrapMapping ? 'MappingProxyType({})' : '{}';
    const entries = keys.map((k) => `${innerPad}${pyRepr(k, 0, opts)}: ${pyRepr(val[k], indent + 4, opts)},`);
    const dictLiteral = `{\n${entries.join('\n')}\n${pad}}`;
    return wrapMapping ? `MappingProxyType(${dictLiteral})` : dictLiteral;
  }
  return String(val);
}

export function generatePyModule(schemes = loadSchemes().map((x) => x.data), options = {}) {
  let version;
  if (options.version !== undefined && options.version !== null) {
    if (typeof options.version !== 'string') {
      throw new RangeError(`Invalid version option: must be a string, got ${typeof options.version}`);
    }
    if (SEMVER_REGEX.test(options.version)) {
      version = semverToPep440(options.version);
    } else if (PEP440_REGEX.test(options.version)) {
      version = options.version;
    } else {
      throw new RangeError(
        `Invalid version option: "${options.version}". Expected valid SemVer (e.g. 1.0.0-alpha.1) or PEP 440 (e.g. 1.0.0a1).`,
      );
    }
  } else {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    version = semverToPep440(pkg.version);
  }

  const sorted = [...schemes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const byId = Object.fromEntries(sorted.map((s) => [s.id, s]));

  // Official qualitative sets with named fields (colors + extras, matching tol_colors.py 2022.10)
  const officialCsetIds = ['bright', 'high-contrast', 'vibrant', 'muted', 'medium-contrast', 'light'];
  const namedCsetDefs = [];
  const namedCsetEntries = [];
  const namedCsetOverloads = [];
  for (const id of officialCsetIds) {
    const s = byId[id];
    const all = [...s.colors, ...(s.extras ?? [])];
    const clsName = id.replace(/(?:^|-)([a-z])/g, (_, ch) => ch.toUpperCase()) + 'Cset';
    const fields = all.map((c) => c.name);
    const hex = all.map((c) => c.hex);
    const fieldLines = fields.map((f) => `    ${f}: str`).join('\n');
    namedCsetDefs.push(`class ${clsName}(NamedTuple):\n${fieldLines}`);
    namedCsetEntries.push(`    ${pyRepr(id, 0)}: ${clsName}(${hex.map((h) => pyRepr(h, 0)).join(', ')}),`);
    namedCsetOverloads.push(`@overload\ndef tol_cset(colorset: Literal[${pyRepr(id, 0)}]) -> ${clsName}: ...`);
  }

  // Site-only discrete sets (values only, no invented names)
  const unnamedCsetIds = ['dark', 'pale', 'groundcover'];
  const unnamedCsets = {};
  for (const id of unnamedCsetIds) {
    const s = byId[id];
    unnamedCsets[id] = s.colors.map((c) => c.hex);
  }

  // Colormaps dictionary (official 17 names + site-only ordered schemes)
  const cmaps = {};
  const addCmap = (name, colors, bad, mode) => {
    cmaps[name] = { colors, bad: bad ?? '#FFFFFF', mode };
  };

  for (const [id, modName] of [
    ['sunset', 'sunset'],
    ['nightfall', 'nightfall'],
    ['burd', 'BuRd'],
    ['prgn', 'PRGn'],
    ['ylorbr', 'YlOrBr'],
  ]) {
    const s = byId[id];
    const fullHex = s.colors.map((c) => c.hex);
    const discHex = s.discreteIndexes ? s.discreteIndexes.map((i) => s.colors[i].hex) : fullHex;
    addCmap(`${modName}_discrete`, discHex, s.bad, 'discrete');
    addCmap(modName, fullHex, s.bad, 'linear');
  }

  addCmap('WhOrBr', byId['whorbr'].colors.map((c) => c.hex), byId['whorbr'].bad, 'linear');
  addCmap('iridescent', byId['iridescent'].colors.map((c) => c.hex), byId['iridescent'].bad, 'linear');

  const rs = byId['rainbow-smooth'];
  for (const sub of rs.subranges ?? []) {
    const slice = rs.colors.slice(sub.from, sub.to + 1).map((c) => c.hex);
    addCmap(sub.id, slice, sub.bad ?? rs.bad, 'linear');
  }

  // Site-only sequential schemes
  const inc = byId['incandescent'];
  addCmap('incandescent', inc.colors.map((c) => c.hex), inc.bad, 'linear');
  addCmap('incandescent_discrete', inc.colors.map((c) => c.hex), inc.bad, 'discrete');

  for (const bId of ['banded-12', 'banded-16', 'banded-20']) {
    const bs = byId[bId];
    addCmap(bId.replace('-', '_'), bs.colors.map((c) => c.hex), bs.bad, 'discrete');
  }

  const rd = byId['rainbow-discrete'];
  const rdColors = rd.colors.map((c) => c.hex);
  const rdLut = rd.lut;
  const rdLutBad = rd.lutBad ?? {};
  const rdDefaultBad = rd.bad ?? '#FFFFFF';

  const schemesDict = Object.fromEntries(
    sorted.map((s) => [
      s.id,
      {
        id: s.id,
        kind: s.kind,
        colors: s.colors.map((c) => c.hex),
        ...(s.extras ? { extras: s.extras.map((c) => c.hex) } : {}),
        ...(s.bad ? { bad: s.bad } : {}),
        interpolation: s.interpolation,
      },
    ]),
  );

  return `${PY_HEADER}
from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Literal, NamedTuple, cast, overload

if TYPE_CHECKING:
    from matplotlib.colors import LinearSegmentedColormap

__version__ = '${version}'

__all__ = [
    '__version__',
    'SCHEMES',
    'OFFICIAL_CSET_NAMES',
    'CSET_NAMES',
    'OFFICIAL_CMAP_NAMES',
    'CMAP_NAMES',
    'tol_cset',
    'tol_cmap_colors',
    'tol_cmap',
    'discretemap',
]

SCHEMES: Final[Mapping[str, Mapping[str, Any]]] = ${pyRepr(schemesDict, 0, { wrapMapping: true })}

OFFICIAL_CSET_NAMES: Final[tuple[str, ...]] = ${pyRepr(officialCsetIds, 0)}

CSET_NAMES: Final[tuple[str, ...]] = ${pyRepr([...officialCsetIds, ...unnamedCsetIds], 0)}

${namedCsetDefs.join('\n\n\n')}

_NAMED_CSETS: Final[Mapping[str, tuple[str, ...]]] = MappingProxyType({
${namedCsetEntries.join('\n')}
})

_UNNAMED_CSETS: Final[Mapping[str, tuple[str, ...]]] = ${pyRepr(unnamedCsets, 0, { wrapMapping: true })}

OFFICIAL_CMAP_NAMES: Final[tuple[str, ...]] = (
    'sunset_discrete', 'sunset', 'nightfall_discrete', 'nightfall',
    'BuRd_discrete', 'BuRd', 'PRGn_discrete', 'PRGn',
    'YlOrBr_discrete', 'YlOrBr', 'WhOrBr', 'iridescent',
    'rainbow_PuRd', 'rainbow_PuBr', 'rainbow_WhRd', 'rainbow_WhBr',
    'rainbow_discrete',
)

_CMAPS: Final[Mapping[str, Mapping[str, Any]]] = ${pyRepr(cmaps, 0, { wrapMapping: true })}

_RAINBOW_DISCRETE_COLORS: Final[tuple[str, ...]] = ${pyRepr(rdColors, 0)}

_RAINBOW_DISCRETE_LUT: Final[tuple[tuple[int, ...], ...]] = ${pyRepr(rdLut, 0)}

_RAINBOW_DISCRETE_BAD: Final[Mapping[str, str]] = ${pyRepr(rdLutBad, 0, { wrapMapping: true })}

_RAINBOW_DISCRETE_DEFAULT_BAD: Final[str] = ${pyRepr(rdDefaultBad, 0)}

CMAP_NAMES: Final[tuple[str, ...]] = OFFICIAL_CMAP_NAMES + (
    'incandescent', 'incandescent_discrete',
    'banded_12', 'banded_16', 'banded_20',
)


@overload
def tol_cset(colorset: None = None) -> tuple[str, ...]: ...
${namedCsetOverloads.join('\n')}
@overload
def tol_cset(colorset: str | None = None) -> tuple[str, ...]: ...


def tol_cset(colorset: str | None = None) -> tuple[str, ...]:
    """
    Discrete colour sets for qualitative and categorical data.

    - When 'colorset' is None, returns 'OFFICIAL_CSET_NAMES'.
    - For schemes from tol_colors.py ('bright', 'high-contrast', 'vibrant',
      'muted', 'medium-contrast', 'light'), returns a namedtuple with the
      official colour names and hex values.
    - For site-only schemes ('dark', 'pale', 'groundcover'), returns a tuple
      of #RRGGBB hex strings (no colour names are invented).
    """
    if colorset is None:
        return OFFICIAL_CSET_NAMES
    if colorset in _NAMED_CSETS:
        return _NAMED_CSETS[colorset]
    if colorset in _UNNAMED_CSETS:
        return _UNNAMED_CSETS[colorset]
    raise ValueError(f"Unknown colorset {colorset!r}. Known sets: {CSET_NAMES}")


@overload
def tol_cmap_colors(colormap: None, lut: None = None) -> tuple[str, ...]: ...
@overload
def tol_cmap_colors(
    colormap: str = 'rainbow_PuRd',
    lut: int | None = None,
) -> tuple[tuple[str, ...], str, Literal['linear', 'discrete']]: ...
@overload
def tol_cmap_colors(
    colormap: str | None = 'rainbow_PuRd',
    lut: int | None = None,
) -> tuple[str, ...] | tuple[tuple[str, ...], str, Literal['linear', 'discrete']]: ...


def tol_cmap_colors(
    colormap: str | None = 'rainbow_PuRd',
    lut: int | None = None,
) -> tuple[str, ...] | tuple[tuple[str, ...], str, Literal['linear', 'discrete']]:
    """
    Return (colors, bad_hex, mode) for an ordered colormap without requiring matplotlib.

    'mode' is either 'linear' or 'discrete'.
    For 'rainbow_discrete', 'lut' selects the number of discrete stops (1..23, default 22).
    """
    if lut is not None and type(lut) is not int:
        raise TypeError(f"lut must be an int or None, got {type(lut).__name__}")
    if colormap is None:
        if lut is not None:
            raise ValueError("lut is only supported for 'rainbow_discrete', got colormap=None")
        return OFFICIAL_CMAP_NAMES
    if colormap == 'rainbow_discrete' or colormap == 'rainbow-discrete':
        if lut is None:
            lut = 22
        elif lut < 1 or lut > len(_RAINBOW_DISCRETE_LUT):
            raise ValueError(
                f"lut for 'rainbow_discrete' must be between 1 and {len(_RAINBOW_DISCRETE_LUT)}, got {lut}"
            )
        idxs = _RAINBOW_DISCRETE_LUT[lut - 1]
        clrs = tuple(_RAINBOW_DISCRETE_COLORS[i] for i in idxs)
        bad = _RAINBOW_DISCRETE_BAD.get(str(lut), _RAINBOW_DISCRETE_DEFAULT_BAD)
        return clrs, bad, 'discrete'
    if isinstance(cast(object, colormap), str):
        normalized = colormap.replace('-', '_') if colormap not in _CMAPS else colormap
        if normalized in _CMAPS:
            if lut is not None:
                raise ValueError(f"lut is only supported for 'rainbow_discrete', got {colormap!r}")
            entry = _CMAPS[normalized]
            return entry['colors'], entry['bad'], entry['mode']
    raise ValueError(f"Unknown colormap {colormap!r}. Known colormaps: {CMAP_NAMES}")


def discretemap(colormap: str, hexclrs: Iterable[str]) -> LinearSegmentedColormap:
    """
    Produce a matplotlib colormap from a list of discrete colours without interpolation.
    Requires matplotlib and numpy.
    """
    import numpy as np
    from matplotlib.colors import LinearSegmentedColormap, to_rgba_array

    clrs = to_rgba_array(list(hexclrs))
    clrs = np.vstack([clrs[0], clrs, clrs[-1]])
    cdict: dict[Literal['red', 'green', 'blue', 'alpha'], Sequence[tuple[float, ...]]] = {}
    rgb_keys: tuple[Literal['red', 'green', 'blue'], ...] = ('red', 'green', 'blue')
    for ki, key in enumerate(rgb_keys):
        cdict[key] = [
            (i / (len(clrs) - 2.0), float(clrs[i, ki]), float(clrs[i + 1, ki]))
            for i in range(len(clrs) - 1)
        ]
    return LinearSegmentedColormap(colormap, cdict)


@overload
def tol_cmap(colormap: None = None, lut: None = None) -> tuple[str, ...]: ...
@overload
def tol_cmap(colormap: str, lut: int | None = None) -> LinearSegmentedColormap: ...
@overload
def tol_cmap(
    colormap: str | None = None,
    lut: int | None = None,
) -> tuple[str, ...] | LinearSegmentedColormap: ...


def tol_cmap(
    colormap: str | None = None,
    lut: int | None = None,
) -> tuple[str, ...] | LinearSegmentedColormap:
    """
    Return a matplotlib colormap for ordered data (continuous or discrete).
    When 'colormap' is None, returns 'OFFICIAL_CMAP_NAMES'.
    Requires matplotlib (imported lazily).
    """
    if colormap is None:
        if lut is not None:
            tol_cmap_colors(None, lut=lut)
        return OFFICIAL_CMAP_NAMES
    clrs, bad, mode = tol_cmap_colors(colormap, lut=lut)
    from matplotlib.colors import LinearSegmentedColormap

    if mode == 'discrete':
        cmap = discretemap(colormap, clrs)
    else:
        cmap = LinearSegmentedColormap.from_list(colormap, list(clrs))
    cmap.set_bad(bad)
    return cmap
`;
}

export function generatePy(opts = {}) {
  const targetDist = resolveOutDir(opts);
  const schemes = loadSchemes().map((x) => x.data);
  const pyDir = join(targetDist, 'py');
  rmSync(pyDir, { recursive: true, force: true });
  mkdirSync(pyDir, { recursive: true });
  const filePath = join(pyDir, 'tol_palettes.py');
  const pyTypedPath = join(pyDir, 'py.typed');
  writeFileSync(filePath, generatePyModule(schemes, opts));
  writeFileSync(pyTypedPath, '');
  return { pyDir, filePath, pyTypedPath };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const cliOutDir = parseCliOutDir();
  const opts = cliOutDir ? { outDir: cliOutDir } : {};
  generatePy(opts);
  console.log('Wrote dist/py/tol_palettes.py and dist/py/py.typed.');
}
