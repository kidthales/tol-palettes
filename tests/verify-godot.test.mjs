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
  verifyGodot,
} from '../tools/verify-godot.mjs';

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

test('verifyGodot stages temp project, passes expected CLI flags, and cleans up tempDir', () => {
  withTempDir((baseDir) => {
    createFixtureBaseDir(baseDir);

    let capturedBin;
    let capturedArgs;
    let capturedOpts;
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
        capturedBin = bin;
        capturedArgs = args;
        capturedOpts = opts;
        stagedTempDir = args[3];
        stagedVerifyGd = readFileSync(join(stagedTempDir, 'verify.gd'), 'utf8');
        stagedProjectGodot = readFileSync(join(stagedTempDir, 'project.godot'), 'utf8');
        stagedAddonExists = existsSync(join(stagedTempDir, 'addons', 'tol_palettes', 'tol_palettes.gd'));
        stagedSchemesExists = existsSync(join(stagedTempDir, 'schemes.json'));
        return {
          status: 0,
          stdout: 'VERIFIED_OK: 22 schemes\n',
          stderr: '',
        };
      },
    });

    assert.equal(out, 'VERIFIED_OK: 22 schemes');
    assert.equal(capturedBin, '/custom/godot4');
    assert.deepEqual(capturedArgs, [
      '--headless',
      '--quit',
      '--path',
      stagedTempDir,
      '--script',
      'res://verify.gd',
    ]);
    assert.deepEqual(capturedOpts, {
      encoding: 'utf8',
      shell: false,
      timeout: 12_500,
      maxBuffer: DEFAULT_GODOT_MAX_BUFFER_BYTES,
    });
    assert.equal(stagedAddonExists, true);
    assert.equal(stagedSchemesExists, true);
    assert.match(stagedProjectGodot, /config_version=5/);
    assert.match(stagedVerifyGd, /for id: String in schemes\.keys\(\):/);
    assert.equal(existsSync(stagedTempDir), false);
  });
});

test('verifyGodot handles ETIMEDOUT, spawn errors, signal termination, and non-zero exits', () => {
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
            capturedTempDir = args[3];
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

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: () => ({ status: 1, stdout: '', stderr: 'VERIFY_FAIL: boom' }),
        }),
      /Godot verification failed \(exit 1\):\n\nVERIFY_FAIL: boom/,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: () => ({ status: null, signal: 'SIGTERM', stdout: '', stderr: '' }),
        }),
      /Godot verification failed \(signal SIGTERM\):/,
    );

    assert.throws(
      () =>
        verifyGodot({
          godotBin: 'godot',
          baseDir,
          spawnFn: () => ({ status: 0, stdout: 'missing marker', stderr: '' }),
        }),
      /Godot verification failed \(exit 0\):\nmissing marker/,
    );
  });
});

test('verifyGodot fails on uid:// warnings or errors even when exit status is 0', () => {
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
              capturedTempDir = args[3];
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
    }
  });
});
