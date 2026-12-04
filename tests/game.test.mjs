import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSchemes } from '../tools/validate.mjs';
import { rgbToHex } from '../tools/generate-js.mjs';
import { generateAllGame } from '../tools/generate-game.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const schemes = loadSchemes().map((x) => x.data);

function parseGpl(text) {
  const lines = text.trimEnd().split('\n');
  assert.equal(lines[0], 'GIMP Palette');
  const nameMatch = lines[1].match(/^Name:\s*(.+)$/);
  assert.ok(nameMatch, 'missing Name header in .gpl');
  const colMatch = lines[2].match(/^Columns:\s*(\d+)$/);
  assert.ok(colMatch, 'missing Columns header in .gpl');

  const comments = [];
  const entries = [];
  for (const line of lines.slice(3)) {
    if (line.startsWith('#')) {
      comments.push(line);
      continue;
    }
    const m = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\t(.+)$/);
    assert.ok(m, `malformed .gpl colour row: "${line}"`);
    const [, r, g, b, label] = m;
    entries.push({
      hex: rgbToHex(Number(r), Number(g), Number(b)),
      label,
    });
  }
  return { name: nameMatch[1], columns: Number(colMatch[1]), comments: comments.join('\n'), entries };
}

test('dist/gpl and dist/aseprite contain valid, attributed .gpl files for all 22 schemes', () => {
  const gplDir = join(root, 'dist', 'gpl');
  const aseDir = join(root, 'dist', 'aseprite');
  assert.equal(readdirSync(gplDir).length, schemes.length);
  assert.equal(readdirSync(aseDir).length, schemes.length);

  for (const s of schemes) {
    const expectedAll = [...s.colors, ...(s.extras ?? [])];
    for (const dir of [gplDir, aseDir]) {
      const raw = readFileSync(join(dir, `${s.id}.gpl`), 'utf8');
      const parsed = parseGpl(raw);
      assert.equal(parsed.name, `tol-${s.id}`);
      assert.match(parsed.comments, /Paul Tol/);
      assert.match(parsed.comments, /NOTICE/);
      assert.match(parsed.comments, /not affiliated with or endorsed by Paul Tol/);
      assert.equal(parsed.entries.length, expectedAll.length);

      parsed.entries.forEach((entry, i) => {
        const srcColor = expectedAll[i];
        assert.equal(entry.hex, srcColor.hex);
        if (srcColor.name) {
          assert.equal(entry.label, srcColor.name);
        } else {
          // No invented colour names: label must be the hex value itself
          assert.equal(entry.label, srcColor.hex);
        }
      });
    }
  }
});

test('dist/godot/addons/tol_palettes contains valid ColorPalette .tres files, .uid, and tol_palettes.gd with no duplicate root files', () => {
  const godotRootDir = join(root, 'dist', 'godot');
  assert.deepEqual(readdirSync(godotRootDir), ['addons'], 'dist/godot must only contain addons/ (no duplicate root files)');
  const godotDir = join(godotRootDir, 'addons', 'tol_palettes');
  const { godotFiles } = generateAllGame(schemes);

  for (const [name, expectedText] of godotFiles) {
    const onDisk = readFileSync(join(godotDir, name), 'utf8');
    assert.equal(onDisk, expectedText, `drift in dist/godot/addons/tol_palettes/${name}`);
    if (!name.endsWith('.uid')) {
      assert.match(onDisk, /Paul Tol/);
      assert.match(onDisk, /NOTICE/);
      assert.match(onDisk, /not affiliated with or endorsed by Paul Tol/);
    }
  }

  const gdUid = readFileSync(join(godotDir, 'tol_palettes.gd.uid'), 'utf8');
  assert.match(gdUid, /^uid:\/\/[a-y0-8]{1,13}\n$/);

  for (const s of schemes) {
    const tres = readFileSync(join(godotDir, `${s.id}.tres`), 'utf8');
    assert.match(tres, /^\[gd_resource type="ColorPalette" format=3 uid="uid:\/\/[a-y0-8]{1,13}"\]/);
    const m = tres.match(/colors = PackedColorArray\(([^)]+)\)/);
    assert.ok(m, `missing PackedColorArray in ${s.id}.tres`);
    const nums = m[1].split(',').map((x) => Number(x.trim()));
    const expectedAll = [...s.colors, ...(s.extras ?? [])];
    assert.equal(nums.length, expectedAll.length * 4);
    for (let i = 0; i < expectedAll.length; i++) {
      const r = Math.round(nums[i * 4] * 255);
      const g = Math.round(nums[i * 4 + 1] * 255);
      const b = Math.round(nums[i * 4 + 2] * 255);
      const a = nums[i * 4 + 3];
      assert.equal(rgbToHex(r, g, b), expectedAll[i].hex);
      assert.equal(a, 1);
    }
  }

  const gd = readFileSync(join(godotDir, 'tol_palettes.gd'), 'utf8');
  assert.match(gd, /class_name TolPalettes/);
  // Named constants exist only for the 6 official module qualitative sets
  const constMatches = [...gd.matchAll(/^const ([A-Z0-9_]+) := Color\("(#[0-9A-F]{6})"\)/gm)];
  const totalNamedInSource = schemes.reduce(
    (sum, s) => sum + [...s.colors, ...(s.extras ?? [])].filter((c) => c.name).length,
    0,
  );
  assert.equal(constMatches.length, totalNamedInSource);

  // Site-only schemes (dark, pale, groundcover, incandescent, banded) must not have any const prefixes
  for (const unnamed of ['DARK_', 'PALE_', 'GROUNDCOVER_', 'INCANDESCENT_', 'BANDED_']) {
    assert.ok(!constMatches.some(([, name]) => name.startsWith(unnamed)), `unexpected constant starting with ${unnamed}`);
  }

  // Assert lut_bad and helper get_discrete_rainbow_bad
  assert.match(gd, /"lut_bad":\s*\{\s*"23":\s*Color\("#777777"\)\s*\}/);
  assert.match(gd, /static func get_discrete_rainbow_bad\(n: int\) -> Color:/);
  assert.match(gd, /scheme\.has\("lut_bad"\) and scheme\["lut_bad"\]\.has\(key\)/);
  assert.doesNotMatch(gd, /if n == 23:/);

  // Assert release-safe error reporting with explicit fallback returns (no debug-only assert())
  assert.match(gd, /static func _report_error\(msg: String\) -> void:\n\tpush_error\(msg\)\n\tassert\(false, msg\)/);
  assert.doesNotMatch(gd, /^\tassert\((?!false,)/m);
  assert.match(gd, /_report_error\("Unknown palette scheme: " \+ scheme_id\)\n\t\treturn PackedColorArray\(\)/);
  assert.match(gd, /_report_error\("Unknown palette scheme: " \+ scheme_id\)\n\t\treturn PackedStringArray\(\)/);
  assert.match(gd, /_report_error\("Unknown named colour: " \+ scheme_id \+ "\." \+ color_name\)\n\t\treturn Color\(\)/);
  assert.match(gd, /_report_error\("rainbow-discrete length must be in 1\.\.23"\)\n\t\treturn PackedColorArray\(\)/);
  assert.match(gd, /_report_error\("rainbow-discrete length must be in 1\.\.23"\)\n\t\treturn Color\(\)/);
  assert.doesNotMatch(gd, /Unknown Paul Tol scheme:/);

  // Assert subranges metadata in rainbow-smooth
  assert.match(gd, /"rainbow-smooth":\s*\{[\s\S]*?"subranges":\s*\[/);
  assert.match(gd, /"id":\s*"rainbow_WhRd"/);
  assert.match(gd, /"id":\s*"rainbow_WhBr"/);
  assert.match(gd, /"id":\s*"rainbow_PuRd"/);
  assert.match(gd, /"id":\s*"rainbow_PuBr"/);
});

