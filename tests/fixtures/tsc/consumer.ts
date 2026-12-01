import {
  schemes,
  schemeList,
  get,
  getScheme,
  getNamed,
  hexToRgb,
  rgbToHex,
  interpolate,
  sample,
  discreteRainbow,
  discreteRainbowBad,
  discreteColors,
  isInterpolatable,
  rainbowDiscrete,
  vibrant,
  type Scheme,
  type SchemeId,
  type InterpolatableScheme,
  type DiscreteOnlyScheme,
  type InterpolatableSchemeId,
  type DiscreteOnlySchemeId,
  type LutScheme,
  type RainbowSubrangeId,
  type HexColor,
  type SchemeColor,
  type SchemeKind,
} from '@kidthales/tol-palettes';

import schemesBundle, { type SchemesBundle } from '@kidthales/tol-palettes/schemes.json';

import sriManifest, { type SriManifest, type SriFileEntry } from '@kidthales/tol-palettes/sri';

// Verify schemes map and types
const brightScheme: Scheme = schemes.bright;
const firstColor: HexColor = brightScheme.colors[0].hex;
const brightById: Scheme = get('bright');
const schemeByName: Scheme = getScheme('bright');
const namedBrightBlue: HexColor = getNamed('bright', 'blue');
const namedMutedExtra: HexColor = getNamed(schemes.muted, 'pale_grey');
const interpolated: HexColor = interpolate('sunset', 0.5);
const sampled: HexColor[] = sample('sunset', 5);
const subrangeId: RainbowSubrangeId = 'rainbow_PuRd';
const subrangeSample: HexColor[] = sample('rainbow-smooth', 5, { subrange: subrangeId });
const maybeInterpolatable: Scheme = get('sunset');
const guardedColor: HexColor | null = isInterpolatable(maybeInterpolatable)
  ? interpolate(maybeInterpolatable, 0.5)
  : null;
const lutScheme: LutScheme = rainbowDiscrete;
const lutStopsByObj: HexColor[] = discreteColors(lutScheme, 5);
const lutStopsById: HexColor[] = discreteColors('rainbow-discrete', 5);
const rainbowStops: HexColor[] = discreteRainbow(10);
const rainbowBadColor: HexColor = discreteRainbowBad(10);
const discreteStops: HexColor[] = discreteColors('muted');

// Verify schemes bundle json types (default export only, matching JSON module semantics)
const bundleComment: string = schemesBundle.$comment;
const bundleSchemes: Readonly<Record<SchemeId, Scheme>> = schemesBundle.schemes;

// Verify SRI manifest types (default export only, matching JSON module semantics)
const manifestPkg: string = sriManifest.package;
const manifestVer: string = sriManifest.version;
const cssSri: SriFileEntry = sriManifest.files['dist/css/tol.css'];

// Negative compile-time assertions: verify that named exports do NOT exist on JSON modules
// @ts-expect-error JSON module has no named export '$comment'
import { $comment } from '@kidthales/tol-palettes/schemes.json';

// @ts-expect-error JSON module has no named export 'pkg'
import { pkg } from '@kidthales/tol-palettes/sri';

// @ts-expect-error Property 'invalid_property' does not exist on SriManifest
const invalidSriProp = sriManifest.invalid_property;

// Negative compile-time assertions: verify discriminated interpolation & discreteColors() overloads
// @ts-expect-error DiscreteOnlySchemeId 'bright' is not interpolatable
const invalidSample = sample('bright', 5);

// @ts-expect-error DiscreteOnlyScheme 'vibrant' is not interpolatable
const invalidInterpolate = interpolate(vibrant, 0.5);

// @ts-expect-error InterpolatableSchemeId 'sunset' does not accept count argument n in discreteColors()
const invalidDiscreteSunset = discreteColors('sunset', 5);

// @ts-expect-error DiscreteOnlySchemeId 'bright' does not accept count argument n in discreteColors()
const invalidDiscreteBright = discreteColors('bright', 5);

export {
  firstColor,
  brightById,
  schemeByName,
  namedBrightBlue,
  namedMutedExtra,
  interpolated,
  sampled,
  subrangeSample,
  guardedColor,
  lutStopsByObj,
  lutStopsById,
  rainbowStops,
  rainbowBadColor,
  discreteStops,
  bundleComment,
  bundleSchemes,
  manifestPkg,
  manifestVer,
  cssSri,
};
