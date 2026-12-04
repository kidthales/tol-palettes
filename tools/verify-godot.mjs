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

export const VERIFY_GD = `extends SceneTree

const TolPalettes = preload("res://addons/tol_palettes/tol_palettes.gd")


func _color_hex(c: Color) -> String:
\treturn "#" + c.to_html(false).to_upper()


func _fail(msg: String) -> void:
\tprinterr("VERIFY_FAIL: " + msg)
\tquit(1)


func _verify_uid(uid_text: String, expected_path: String) -> Resource:
\tif uid_text.is_empty() or not uid_text.begins_with("uid://"):
\t\t_fail("Missing or malformed uid:// string for " + expected_path + ": " + uid_text)
\t\treturn null
\tvar uid_id: int = ResourceUID.text_to_id(uid_text)
\tif uid_id == ResourceUID.INVALID_ID:
\t\t_fail("ResourceUID.text_to_id returned INVALID_ID for " + expected_path + " (" + uid_text + ")")
\t\treturn null
\tvar canonical_uid: String = ResourceUID.id_to_text(uid_id)
\tif canonical_uid != uid_text:
\t\t_fail("Non-canonical uid:// string for " + expected_path + ": got " + uid_text + ", canonical " + canonical_uid)
\t\treturn null
\tif not ResourceUID.has_id(uid_id):
\t\t_fail("ResourceUID.has_id is false for " + expected_path + " (" + uid_text + ")")
\t\treturn null
\tvar resolved_path: String = ResourceUID.get_id_path(uid_id)
\tif resolved_path != expected_path:
\t\t_fail("ResourceUID.get_id_path mismatch for " + uid_text + ": got " + resolved_path + ", want " + expected_path)
\t\treturn null
\tvar res_by_uid: Resource = ResourceLoader.load(uid_text)
\tif res_by_uid == null:
\t\t_fail("ResourceLoader.load failed for UID " + uid_text + " (" + expected_path + ")")
\t\treturn null
\treturn res_by_uid


func _init() -> void:
\tvar gd_path := "res://addons/tol_palettes/tol_palettes.gd"
\tvar gd_uid_path := "res://addons/tol_palettes/tol_palettes.gd.uid"
\tvar gd_uid_text := FileAccess.get_file_as_string(gd_uid_path).strip_edges()
\tif gd_uid_text.is_empty():
\t\t_fail("Failed to read " + gd_uid_path)
\t\treturn
\tvar gd_res := _verify_uid(gd_uid_text, gd_path)
\tif gd_res == null:
\t\treturn
\tif gd_res != TolPalettes:
\t\t_fail("UID-loaded tol_palettes.gd does not match preloaded TolPalettes script")
\t\treturn

\tvar tres_header_re := RegEx.new()
\tif tres_header_re.compile('^\\\\[gd_resource\\\\b[^\\\\]]*\\\\buid="([^"]+)"') != OK:
\t\t_fail("Failed to compile .tres header UID regex")
\t\treturn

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
\t\tvar tres_raw := FileAccess.get_file_as_string(tres_path)
\t\tif tres_raw.is_empty():
\t\t\t_fail("Failed to read " + tres_path)
\t\t\treturn
\t\tvar tres_header := tres_raw.get_slice("\\n", 0).strip_edges()
\t\tvar uid_match: RegExMatch = tres_header_re.search(tres_header)
\t\tif uid_match == null:
\t\t\t_fail("Missing uid:// header in " + tres_path)
\t\t\treturn
\t\tvar tres_uid_text: String = uid_match.get_string(1)
\t\tvar res_by_uid := _verify_uid(tres_uid_text, tres_path)
\t\tif res_by_uid == null:
\t\t\treturn
\t\tvar res := ResourceLoader.load(tres_path)
\t\tif res == null:
\t\t\t_fail("Failed to load " + tres_path)
\t\t\treturn
\t\tif res_by_uid != res:
\t\t\t_fail("UID-loaded resource mismatch for " + tres_path)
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

function runGodotStep(godotBin, args, { timeoutMs, maxBuffer, spawnFn, requireVerifiedOk }) {
  const res = spawnFn(godotBin, args, {
    encoding: 'utf8',
    shell: false,
    timeout: timeoutMs,
    maxBuffer,
  });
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
  if (res.status !== 0 || (requireVerifiedOk && !combined.includes('VERIFIED_OK:'))) {
    const exitDetail =
      res.status !== null && res.status !== undefined ? `exit ${res.status}` : `signal ${res.signal ?? 'unknown'}`;
    throw new Error(`Godot verification failed (${exitDetail}):\n${combined}`);
  }
  return combined.trim();
}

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

    runGodotStep(godotBin, ['--headless', '--import', '--path', tempDir], {
      timeoutMs,
      maxBuffer,
      spawnFn,
      requireVerifiedOk: false,
    });
    return runGodotStep(godotBin, ['--headless', '--quit', '--path', tempDir, '--script', 'res://verify.gd'], {
      timeoutMs,
      maxBuffer,
      spawnFn,
      requireVerifiedOk: true,
    });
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
