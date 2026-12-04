// Opt-in headless Godot 4.x verification script (invoked via `npm run verify:godot`).
// Excluded from `npm test`, CI, and the npm tarball `files` list.
// Requires $GODOT_BIN (or `godot` on PATH) pointing to a Godot 4.x executable.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDirectCli } from './path-jail.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const DEFAULT_GODOT_TIMEOUT_MS = 30_000;
export const DEFAULT_GODOT_MAX_BUFFER_BYTES = 4 * 1024 * 1024;
export const RM_RETRY_OPTIONS = Object.freeze({
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 100,
});

const VERIFY_GD = `extends SceneTree

const TolPalettes = preload("res://addons/tol_palettes/tol_palettes.gd")


func _color_hex(c: Color) -> String:
\treturn "#" + c.to_html(false).to_upper()


func _fail(msg: String) -> void:
\tprinterr("VERIFY_FAIL: " + msg)
\tquit(1)


func _init() -> void:
\tvar raw := FileAccess.get_file_as_string("res://schemes.json")
\tif raw.is_empty():
\t\t_fail("Failed to read res://schemes.json")
\t\treturn
\tvar parsed = JSON.parse_string(raw)
\tif typeof(parsed) != TYPE_DICTIONARY or not parsed.has("schemes"):
\t\t_fail("Invalid res://schemes.json structure")
\t\treturn
\tvar schemes: Dictionary = parsed["schemes"]
\tvar verified_count := 0

\tfor id: String in schemes.keys():
\t\tvar s: Dictionary = schemes[id]
\t\tvar expected_colors: Array = s["colors"]
\t\tvar expected_extras: Array = s.get("extras", [])
\t\tvar expected_all := []
\t\texpected_all.append_array(expected_colors)
\t\texpected_all.append_array(expected_extras)

\t\tvar tres_path := "res://addons/tol_palettes/" + id + ".tres"
\t\tvar res := ResourceLoader.load(tres_path)
\t\tif res == null:
\t\t\t_fail("Failed to load " + tres_path)
\t\t\treturn
\t\tvar tres_colors: PackedColorArray = res.get("colors")
\t\tif tres_colors.size() != expected_all.size():
\t\t\t_fail(tres_path + " colour count mismatch")
\t\t\treturn
\t\tfor i in range(expected_all.size()):
\t\t\tvar got_hex := _color_hex(tres_colors[i])
\t\t\tvar want_hex: String = expected_all[i]["hex"]
\t\t\tif got_hex != want_hex:
\t\t\t\t_fail(tres_path + "[" + str(i) + "] got " + got_hex + " want " + want_hex)
\t\t\t\treturn

\t\tvar gd_colors := TolPalettes.get_colors(id)
\t\tvar gd_hex := TolPalettes.get_hex(id)
\t\tif gd_colors.size() != expected_colors.size() or gd_hex.size() != expected_colors.size():
\t\t\t_fail("TolPalettes.get_colors/get_hex size mismatch for " + id)
\t\t\treturn
\t\tfor i in range(expected_colors.size()):
\t\t\tvar want_hex: String = expected_colors[i]["hex"]
\t\t\tif _color_hex(gd_colors[i]) != want_hex or gd_hex[i] != want_hex:
\t\t\t\t_fail("TolPalettes colour mismatch for " + id + "[" + str(i) + "]")
\t\t\t\treturn

\t\tfor entry in expected_all:
\t\t\tif entry.has("name") and entry["name"] != "":
\t\t\t\tvar named_color := TolPalettes.get_named(id, entry["name"])
\t\t\t\tif _color_hex(named_color) != entry["hex"]:
\t\t\t\t\t_fail("TolPalettes.get_named mismatch for " + id + "." + entry["name"])
\t\t\t\t\treturn

\t\tif s.has("bad"):
\t\t\tvar bad_color := TolPalettes.get_bad(id)
\t\t\tif _color_hex(bad_color) != s["bad"]:
\t\t\t\t_fail("TolPalettes.get_bad mismatch for " + id)
\t\t\t\treturn

\t\tif s.has("lut"):
\t\t\tvar lut: Array = s["lut"]
\t\t\tvar lut_bad: Dictionary = s.get("lutBad", {})
\t\t\tfor n in range(1, lut.size() + 1):
\t\t\t\tvar dr := TolPalettes.get_discrete_rainbow(n)
\t\t\t\tvar dc := TolPalettes.get_discrete_colors(id, n)
\t\t\t\tvar row: Array = lut[n - 1]
\t\t\t\tif dr.size() != row.size() or dc.size() != row.size():
\t\t\t\t\t_fail("rainbow-discrete length mismatch for n=" + str(n))
\t\t\t\t\treturn
\t\t\t\tfor i in range(row.size()):
\t\t\t\t\tvar want_hex: String = expected_colors[int(row[i])]["hex"]
\t\t\t\t\tif _color_hex(dr[i]) != want_hex or _color_hex(dc[i]) != want_hex:
\t\t\t\t\t\t_fail("rainbow-discrete hex mismatch at n=" + str(n))
\t\t\t\t\t\treturn
\t\t\t\tvar want_bad: String = lut_bad.get(str(n), s["bad"])
\t\t\t\tif _color_hex(TolPalettes.get_discrete_rainbow_bad(n)) != want_bad:
\t\t\t\t\t_fail("get_discrete_rainbow_bad mismatch at n=" + str(n))
\t\t\t\t\treturn
\t\t\tif TolPalettes.get_discrete_colors(id).size() != lut[lut.size() - 1].size():
\t\t\t\t_fail("get_discrete_colors default length mismatch for " + id)
\t\t\t\treturn
\t\telse:
\t\t\tvar disc := TolPalettes.get_discrete_colors(id)
\t\t\tif s.has("discreteIndexes"):
\t\t\t\tvar idxs: Array = s["discreteIndexes"]
\t\t\t\tif disc.size() != idxs.size():
\t\t\t\t\t_fail("discreteIndexes size mismatch for " + id)
\t\t\t\t\treturn
\t\t\t\tfor i in range(idxs.size()):
\t\t\t\t\tif _color_hex(disc[i]) != expected_colors[int(idxs[i])]["hex"]:
\t\t\t\t\t\t_fail("discreteIndexes hex mismatch for " + id)
\t\t\t\t\t\treturn
\t\t\telse:
\t\t\t\tif disc.size() != expected_colors.size():
\t\t\t\t\t_fail("get_discrete_colors size mismatch for " + id)
\t\t\t\t\treturn

\t\tif s["interpolation"] != "none":
\t\t\tvar c0 := TolPalettes.interpolate(id, 0.0)
\t\t\tvar c1 := TolPalettes.interpolate(id, 1.0)
\t\t\tif _color_hex(c0) != expected_colors[0]["hex"] or _color_hex(c1) != expected_colors[expected_colors.size() - 1]["hex"]:
\t\t\t\t_fail("interpolate endpoint mismatch for " + id)
\t\t\t\treturn
\t\t\tvar sampled := TolPalettes.sample(id, 5)
\t\t\tif sampled.size() != 5 or TolPalettes.sample(id, 1).size() != 1:
\t\t\t\t_fail("sample count mismatch for " + id)
\t\t\t\treturn
\t\t\tif s.has("subranges"):
\t\t\t\tfor sr in s["subranges"]:
\t\t\t\t\tvar sr_id: String = sr["id"]
\t\t\t\t\tvar sc0 := TolPalettes.interpolate(id, 0.0, sr_id)
\t\t\t\t\tvar sc1 := TolPalettes.interpolate(id, 1.0, sr_id)
\t\t\t\t\tif _color_hex(sc0) != expected_colors[int(sr["from"])]["hex"] or _color_hex(sc1) != expected_colors[int(sr["to"])]["hex"]:
\t\t\t\t\t\t_fail("subrange interpolate endpoint mismatch for " + id + "." + sr_id)
\t\t\t\t\t\treturn
\t\t\t\t\tif TolPalettes.sample(id, 3, sr_id).size() != 3:
\t\t\t\t\t\t_fail("subrange sample count mismatch for " + id + "." + sr_id)
\t\t\t\t\t\treturn

\t\tverified_count += 1

\tprint("VERIFIED_OK: " + str(verified_count) + " schemes")
\tquit(0)
`;

export function verifyGodot({
  godotBin = process.env.GODOT_BIN || 'godot',
  baseDir = root,
  timeoutMs = DEFAULT_GODOT_TIMEOUT_MS,
  maxBuffer = DEFAULT_GODOT_MAX_BUFFER_BYTES,
  spawnFn = spawnSync,
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`Invalid timeoutMs "${timeoutMs}": must be a positive number.`);
  }
  if (!Number.isFinite(maxBuffer) || maxBuffer <= 0) {
    throw new Error(`Invalid maxBuffer "${maxBuffer}": must be a positive number.`);
  }
  const addonSrc = join(baseDir, 'dist', 'godot', 'addons', 'tol_palettes');
  const schemesSrc = join(baseDir, 'dist', 'json', 'schemes.json');
  if (!existsSync(addonSrc)) {
    throw new Error(`Missing Godot addon directory: ${addonSrc}. Run \`npm run generate:game\` first.`);
  }
  if (!existsSync(schemesSrc)) {
    throw new Error(`Missing schemes bundle: ${schemesSrc}. Run \`npm run generate:js\` first.`);
  }

  const tempDir = mkdtempSync(join(tmpdir(), 'tol-palettes-godot-'));
  try {
    cpSync(addonSrc, join(tempDir, 'addons', 'tol_palettes'), { recursive: true });
    writeFileSync(join(tempDir, 'schemes.json'), readFileSync(schemesSrc, 'utf8'));
    writeFileSync(
      join(tempDir, 'project.godot'),
      `config_version=5\n\n[application]\n\nconfig/name="tol_palettes_verify"\n`,
    );
    writeFileSync(join(tempDir, 'verify.gd'), VERIFY_GD);

    const res = spawnFn(
      godotBin,
      ['--headless', '--quit', '--path', tempDir, '--script', 'res://verify.gd'],
      {
        encoding: 'utf8',
        shell: false,
        timeout: timeoutMs,
        maxBuffer,
      },
    );
    if (res.error) {
      if (res.error.code === 'ETIMEDOUT') {
        const timedOutOutput = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
        throw new Error(
          `Godot verification timed out after ${timeoutMs}ms (${godotBin})${timedOutOutput ? `:\n${timedOutOutput}` : '.'}`,
        );
      }
      if (res.error.code === 'ENOBUFS') {
        throw new Error(
          `Godot verification output exceeded maxBuffer (${maxBuffer} bytes) for "${godotBin}".`,
        );
      }
      throw new Error(
        `Failed to execute Godot binary "${godotBin}": ${res.error.message}. Set GODOT_BIN=/path/to/godot4 and re-run \`npm run verify:godot\`.`,
      );
    }

    const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`;
    const hasUidWarning = /(?:warning|error).*uid:\/\/|uid:\/\/.*(?:invalid|rewrit|unrecognized|not found)/i.test(combined);
    if (hasUidWarning) {
      throw new Error(`Godot emitted uid:// warning or error:\n${combined}`);
    }
    if (res.status !== 0 || !combined.includes('VERIFIED_OK:')) {
      const exitDetail =
        res.status !== null && res.status !== undefined ? `exit ${res.status}` : `signal ${res.signal ?? 'unknown'}`;
      throw new Error(`Godot verification failed (${exitDetail}):\n${combined}`);
    }
    return combined.trim();
  } finally {
    rmSync(tempDir, RM_RETRY_OPTIONS);
  }
}

if (isDirectCli(import.meta.url)) {
  try {
    const out = verifyGodot();
    console.log(out);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
