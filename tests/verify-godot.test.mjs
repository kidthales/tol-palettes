import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GODOT_MAX_BUFFER_BYTES,
  DEFAULT_GODOT_TIMEOUT_MS,
  RM_RETRY_OPTIONS,
  VERIFY_GD,
  verifyGodot,
} from '../tools/verify-godot.mjs';
import { loadSchemes } from '../tools/validate.mjs';
import { uidTextToId } from '../tools/generate-game.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function withTempDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'tol-verify-godot-test-'));
  try {
    return fn(dir);
  } finally {
    rmSync(dir, RM_RETRY_OPTIONS);
  }
}

function createFixtureBaseDir(baseDir) {
  const addonDir = join(baseDir, 'dist', 'godot', 'addons', 'tol_palettes');
  const jsonDir = join(baseDir, 'dist', 'json');
  mkdirSync(addonDir, { recursive: true });
  mkdirSync(jsonDir, { recursive: true });
  writeFileSync(join(addonDir, 'tol_palettes.gd'), 'class_name TolPalettes\n');
  writeFileSync(join(jsonDir, 'schemes.json'), JSON.stringify({ schemes: {} }));
}

test('verifyGodot exports expected timeout, maxBuffer, and rmSync retry constants', () => {
  assert.equal(DEFAULT_GODOT_TIMEOUT_MS, 30_000);
  assert.equal(DEFAULT_GODOT_MAX_BUFFER_BYTES, 4 * 1024 * 1024);
  assert.equal(Object.isFrozen(RM_RETRY_OPTIONS), true);
  assert.deepEqual(RM_RETRY_OPTIONS, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

test('verifyGodot validates timeoutMs, maxBuffer, and required generated artifacts', () => {
  for (const badTimeout of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '30000']) {
    assert.throws(
      () => verifyGodot({ baseDir: root, timeoutMs: badTimeout, spawnFn: () => ({ status: 0 }) }),
      /Invalid timeoutMs .*: must be a positive number\./,
    );
  }
  for (const badMaxBuffer of [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '1048576']) {
    assert.throws(
      () => verifyGodot({ baseDir: root, maxBuffer: badMaxBuffer, spawnFn: () => ({ status: 0 }) }),
      /Invalid maxBuffer .*: must be a positive number\./,
    );
  }

  withTempDir((dir) => {
    assert.throws(
      () => verifyGodot({ baseDir: dir, spawnFn: () => ({ status: 0 }) }),
      /Missing Godot addon directory: .*Run `npm run generate:game` first\./,
    );

    mkdirSync(join(dir, 'dist', 'godot', 'addons', 'tol_palettes'), { recursive: true });
    assert.throws(
      () => verifyGodot({ baseDir: dir, spawnFn: () => ({ status: 0 }) }),
      /Missing schemes bundle: .*Run `npm run generate:js` first\./,
    );
  });
});

test('verifyGodot stages temp project, runs --import then --script with expected CLI flags, and cleans up tempDir', () => {
  withTempDir((baseDir) => {
    createFixtureBaseDir(baseDir);

    const calls = [];
    let stagedTempDir;
    let stagedVerifyGd;
    let stagedProjectGodot;
    let stagedAddonExists = false;
    let stagedSchemesExists = false;

    const out = verifyGodot({
      godotBin: '/custom/godot4',
      baseDir,
      timeoutMs: 12_500,
      spawnFn: (bin, args, opts) => {
        calls.push({ bin, args, opts });
        stagedTempDir = args[args.indexOf('--path') + 1];
        if (calls.length === 1) {
          stagedVerifyGd = readFileSync(join(stagedTempDir, 'verify.gd'), 'utf8');
          stagedProjectGodot = readFileSync(join(stagedTempDir, 'project.godot'), 'utf8');
          stagedAddonExists = existsSync(join(stagedTempDir, 'addons', 'tol_palettes', 'tol_palettes.gd'));
          stagedSchemesExists = existsSync(join(stagedTempDir, 'schemes.json'));
          return {
            status: 0,
            stdout: 'Import complete\n',
            stderr: '',
          };
        }
        return {
          status: 0,
          stdout: 'VERIFIED_OK: 22 schemes\n',
          stderr: '',
        };
      },
    });

    assert.equal(out, 'VERIFIED_OK: 22 schemes');
    assert.equal(calls.length, 2);
    assert.equal(calls[0].bin, '/custom/godot4');
    assert.deepEqual(calls[0].args, ['--headless', '--import', '--path', stagedTempDir]);
    assert.deepEqual(calls[0].opts, {
      encoding: 'utf8',
      shell: false,
      timeout: 12_500,
      maxBuffer: DEFAULT_GODOT_MAX_BUFFER_BYTES,
    });
    assert.equal(calls[1].bin, '/custom/godot4');
    assert.deepEqual(calls[1].args, [
      '--headless',
      '--quit',
      '--path',
      stagedTempDir,
      '--script',
      'res://verify.gd',
    ]);
    assert.deepEqual(calls[1].opts, {
      encoding: 'utf8',
      shell: false,
      timeout: 12_500,
      maxBuffer: DEFAULT_GODOT_MAX_BUFFER_BYTES,
    });
    assert.equal(stagedAddonExists, true);
    assert.equal(stagedSchemesExists, true);
    assert.match(stagedProjectGodot, /config_version=5/);
    assert.match(stagedVerifyGd, /for id: String in schemes\.keys\(\):/);
    assert.match(stagedVerifyGd, /tol_palettes\.gd\.uid/);
    assert.match(stagedVerifyGd, /ResourceUID\.text_to_id/);
    assert.match(stagedVerifyGd, /ResourceUID\.INVALID_ID/);
    assert.match(stagedVerifyGd, /ResourceUID\.id_to_text/);
    assert.match(stagedVerifyGd, /ResourceUID\.has_id/);
    assert.match(stagedVerifyGd, /ResourceUID\.get_id_path/);
    assert.match(stagedVerifyGd, /ResourceLoader\.load\(uid_text\)/);
    assert.equal(existsSync(stagedTempDir), false);
  });
});

test('verifyGodot handles ETIMEDOUT, spawn errors, signal termination, and non-zero exits across both phases', () => {
  withTempDir((baseDir) => {
    createFixtureBaseDir(baseDir);

    let capturedTempDir;
    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot-headless',
          baseDir,
          timeoutMs: 5_000,
          spawnFn: (_bin, args) => {
            capturedTempDir = args[args.indexOf('--path') + 1];
            const err = new Error('spawnSync godot-headless ETIMEDOUT');
            err.code = 'ETIMEDOUT';
            return { error: err, stdout: 'partial out', stderr: 'partial err' };
          },
        }),
      /Godot verification timed out after 5000ms \(godot-headless\):\npartial out\npartial err/,
    );
    assert.equal(existsSync(capturedTempDir), false);

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot-headless',
          baseDir,
          timeoutMs: 5_000,
          spawnFn: () => {
            const err = new Error('spawnSync godot-headless ETIMEDOUT');
            err.code = 'ETIMEDOUT';
            return { error: err, stdout: '', stderr: '' };
          },
        }),
      /Godot verification timed out after 5000ms \(godot-headless\)\.$/,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot-chatty',
          baseDir,
          maxBuffer: 2048,
          spawnFn: () => {
            const err = new Error('spawnSync godot-chatty ENOBUFS');
            err.code = 'ENOBUFS';
            return { error: err };
          },
        }),
      /Godot verification output exceeded maxBuffer \(2048 bytes\) for "godot-chatty"\./,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'missing-godot',
          baseDir,
          spawnFn: () => {
            const err = new Error('spawnSync missing-godot ENOENT');
            err.code = 'ENOENT';
            return { error: err };
          },
        }),
      /Failed to execute Godot binary "missing-godot": spawnSync missing-godot ENOENT\. Set GODOT_BIN=\/path\/to\/godot4/,
    );

    // Non-zero exit on --import must fail immediately without invoking --script
    let importFailCalls = 0;
    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: () => {
            importFailCalls += 1;
            return { status: 1, stdout: '', stderr: 'IMPORT_FAIL: boom' };
          },
        }),
      /Godot verification failed \(exit 1\):\n\nIMPORT_FAIL: boom/,
    );
    assert.equal(importFailCalls, 1);

    // Non-zero exit on --script after clean --import
    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: (_bin, args) =>
            args.includes('--import')
              ? { status: 0, stdout: '', stderr: '' }
              : { status: 1, stdout: '', stderr: 'VERIFY_FAIL: boom' },
        }),
      /Godot verification failed \(exit 1\):\n\nVERIFY_FAIL: boom/,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: (_bin, args) =>
            args.includes('--import')
              ? { status: 0, stdout: '', stderr: '' }
              : { status: null, signal: 'SIGTERM', stdout: '', stderr: '' },
        }),
      /Godot verification failed \(signal SIGTERM\):/,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: (_bin, args) =>
            args.includes('--import')
              ? { status: 0, stdout: '', stderr: '' }
              : { status: 0, stdout: 'missing marker', stderr: '' },
        }),
      /Godot verification failed \(exit 0\):\nmissing marker/,
    );
  });
});

test('verifyGodot fails on uid:// warnings or errors during --import or --script even when exit status is 0', () => {
  withTempDir((baseDir) => {
    createFixtureBaseDir(baseDir);

    const uidWarningSamples = [
      'WARNING: res://addons/tol_palettes/bright.tres: invalid uid://abcdef1234',
      'ERROR: uid://abcdef1234 not found, falling back to path',
      'uid://abcdef1234 was rewritten during load',
      'WARNING: unrecognized UID uid://abcdef1234',
    ];

    for (const warningLine of uidWarningSamples) {
      let capturedTempDir;
      assert.throws(
        () =>
          verifyGodot({
            godotBin: 'godot',
            baseDir,
            spawnFn: (_bin, args) => {
              capturedTempDir = args[args.indexOf('--path') + 1];
              if (args.includes('--import')) {
                return { status: 0, stdout: '', stderr: '' };
              }
              return {
                status: 0,
                stdout: 'VERIFIED_OK: 22 schemes\n',
                stderr: `${warningLine}\n`,
              };
            },
          }),
        /Godot emitted uid:\/\/ warning or error:/,
      );
      assert.equal(existsSync(capturedTempDir), false);

      // Also catch uid:// warnings emitted during the --import phase before --script runs
      let importPhaseCalls = 0;
      assert.throws(
        () =>
          verifyGodot({
            godotBin: 'godot',
            baseDir,
            spawnFn: () => {
              importPhaseCalls += 1;
              return {
                status: 0,
                stdout: '',
                stderr: `${warningLine}\n`,
              };
            },
          }),
        /Godot emitted uid:\/\/ warning or error:/,
      );
      assert.equal(importPhaseCalls, 1);
    }
  });
});

test('VERIFY_GD UID header regex and engine-native UID assertions cover tol_palettes.gd.uid and all 22 .tres fixtures', () => {
  const regexMatch = VERIFY_GD.match(/tres_header_re\.compile\('([^']+)'\)/);
  assert.ok(regexMatch, 'VERIFY_GD must compile tres_header_re');
  const tresHeaderRe = new RegExp(regexMatch[1].replaceAll('\\\\', '\\'));

  const addonDir = join(root, 'dist', 'godot', 'addons', 'tol_palettes');
  const gdUid = readFileSync(join(addonDir, 'tol_palettes.gd.uid'), 'utf8').trim();
  assert.match(gdUid, /^uid:\/\/[a-y0-8]+$/);
  assert.notEqual(uidTextToId(gdUid), -1n);

  const seenUids = new Set([gdUid]);
  const schemes = loadSchemes().map((x) => x.data);
  assert.equal(schemes.length, 22);

  for (const s of schemes) {
    const tresPath = join(addonDir, `${s.id}.tres`);
    const firstLine = readFileSync(tresPath, 'utf8').split('\n')[0].trim();
    const m = firstLine.match(tresHeaderRe);
    assert.ok(m, `tres_header_re failed to extract uid:// from ${s.id}.tres header: ${firstLine}`);
    assert.notEqual(uidTextToId(m[1]), -1n);
    assert.equal(seenUids.has(m[1]), false, `Duplicate UID ${m[1]} on ${s.id}.tres`);
    seenUids.add(m[1]);
  }

  assert.equal(tresHeaderRe.test('[gd_resource type="ColorPalette" format=3]'), false);
  assert.equal(tresHeaderRe.test('; uid="uid://b5sn1d4sbrrt7"'), false);
});
