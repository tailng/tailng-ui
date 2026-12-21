import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, describe, it } from 'node:test';

const workspaceRoot = resolve(import.meta.dirname, '..');
const scriptPath = join(workspaceRoot, 'tools/build-deploy-docs.sh');
const wranglerConfigPath = join(workspaceRoot, 'wrangler.docs.jsonc');
const fixtures = [];

const createFixture = ({ nodeVersion, withOutput = false } = {}) => {
  const root = mkdtempSync(join(tmpdir(), 'tailng-docs-deploy-'));
  const bin = join(root, 'bin');
  const dist = join(root, 'dist');
  const commandLog = join(root, 'commands.log');
  const pnpmPath = join(bin, 'pnpm');

  fixtures.push(root);
  mkdirSync(bin, { recursive: true });

  writeFileSync(
    pnpmPath,
    `#!/usr/bin/env bash
set -eu
printf '%s\\n' "$*" >> "\${COMMAND_LOG}"
if [ "\${FAIL_PNPM_ARGS:-}" = "$*" ]; then
  exit 42
fi
if [ "$*" = "run \${DOCS_BUILD_SCRIPT}" ]; then
  mkdir -p "\${DOCS_DIST}"
  printf '<!doctype html>\\n' > "\${DOCS_DIST}/index.html"
  printf '/*\\n  Cache-Control: public, max-age=0, must-revalidate\\n' > "\${DOCS_DIST}/_headers"
  printf 'console.log("docs");\\n' > "\${DOCS_DIST}/main-test.js"
fi
`,
  );
  chmodSync(pnpmPath, 0o755);

  if (nodeVersion) {
    const nodePath = join(bin, 'node');
    writeFileSync(
      nodePath,
      `#!/usr/bin/env bash
if [ "\${1:-}" = "-v" ]; then
  printf '%s\\n' '${nodeVersion}'
  exit 0
fi
exit 1
`,
    );
    chmodSync(nodePath, 0o755);
  }

  if (withOutput) {
    mkdirSync(dist, { recursive: true });
    writeFileSync(join(dist, 'index.html'), '<!doctype html>\n');
    writeFileSync(join(dist, '_headers'), '/*\n  Cache-Control: public\n');
    writeFileSync(join(dist, 'main-test.js'), 'console.log("docs");\n');
  }

  return { bin, commandLog, dist, root };
};

const runScript = (fixture, args = [], env = {}) =>
  spawnSync('bash', [scriptPath, ...args], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${fixture.bin}:${process.env.PATH}`,
      COMMAND_LOG: fixture.commandLog,
      DOCS_ASSETS_DIR: join(fixture.dist, 'assets'),
      DOCS_BUILD_SCRIPT: 'fixture-build',
      DOCS_DIST: fixture.dist,
      DOCS_PRERENDER_SCRIPT: 'fixture-prerender',
      DOCS_RELEASE_BRANCH: 'test-branch',
      DOCS_VERIFY_SCRIPT: 'fixture-verify',
      DOCS_WRANGLER_CONFIG: wranglerConfigPath,
      NVM_DIR: join(fixture.root, 'missing-nvm'),
      REQUIRED_NODE_MAJOR: process.versions.node.split('.')[0],
      CF_DOCS_WORKER_NAME: '',
      CF_DOCS_PROJECT_NAME: '',
      CF_PAGES_PROJECT_NAME: '',
      CLOUDFLARE_ACCOUNT_ID: '',
      CLOUDFLARE_API_TOKEN: '',
      ...env,
    },
  });

const readCommands = (fixture) => {
  try {
    return readFileSync(fixture.commandLog, 'utf8').trim().split('\n').filter(Boolean);
  } catch {
    return [];
  }
};

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    rmSync(fixture, { force: true, recursive: true });
  }
});

describe('build-deploy-docs', () => {
  it('defaults to all and runs the build pipeline before the Worker deployment', () => {
    const fixture = createFixture();
    const result = runScript(fixture, [], {
      CF_DOCS_WORKER_NAME: 'tailng-docs-test',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readCommands(fixture), [
      'run fixture-verify',
      'exec puppeteer browsers install chrome',
      'run fixture-build',
      'run fixture-prerender',
      `exec wrangler deploy --config ${wranglerConfigPath} --name tailng-docs-test`,
    ]);
    assert.match(readFileSync(join(fixture.dist, 'assets/info.txt'), 'utf8'), /branch=test-branch/);
  });

  it('builds without Cloudflare deployment configuration', () => {
    const fixture = createFixture();
    const result = runScript(fixture, ['build']);

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readCommands(fixture), [
      'run fixture-verify',
      'exec puppeteer browsers install chrome',
      'run fixture-build',
      'run fixture-prerender',
    ]);
  });

  it('deploys an existing build without rebuilding or changing release metadata', () => {
    const fixture = createFixture({ withOutput: true });
    mkdirSync(join(fixture.dist, 'assets'), { recursive: true });
    writeFileSync(join(fixture.dist, 'assets/info.txt'), 'existing-release\n');

    const result = runScript(fixture, ['deploy'], {
      CF_DOCS_WORKER_NAME: 'tailng-docs-test',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(readCommands(fixture), [
      `exec wrangler deploy --config ${wranglerConfigPath} --name tailng-docs-test`,
    ]);
    assert.equal(readFileSync(join(fixture.dist, 'assets/info.txt'), 'utf8'), 'existing-release\n');
  });

  it('accepts the legacy docs project variable as a Worker name fallback', () => {
    const fixture = createFixture({ withOutput: true });
    const result = runScript(fixture, ['deploy'], {
      CF_DOCS_PROJECT_NAME: 'legacy-docs-name',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    assert.equal(result.status, 0, result.stderr);
    assert.match(readCommands(fixture).at(-1), /--name legacy-docs-name$/);
  });

  it('rejects deployment when the Worker name is missing', () => {
    const fixture = createFixture({ withOutput: true });
    const result = runScript(fixture, ['deploy'], {
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Missing Worker name/);
    assert.deepEqual(readCommands(fixture), []);
  });

  it('rejects deployment when the existing build is incomplete', () => {
    const fixture = createFixture();
    const result = runScript(fixture, ['deploy'], {
      CF_DOCS_WORKER_NAME: 'tailng-docs-test',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /output directory does not exist/);
    assert.deepEqual(readCommands(fixture), []);
  });

  it('does not deploy when verification fails', () => {
    const fixture = createFixture();
    const result = runScript(fixture, ['all'], {
      CF_DOCS_WORKER_NAME: 'tailng-docs-test',
      CLOUDFLARE_ACCOUNT_ID: 'test-account',
      CLOUDFLARE_API_TOKEN: 'test-token',
      FAIL_PNPM_ARGS: 'run fixture-verify',
    });

    assert.equal(result.status, 42);
    assert.deepEqual(readCommands(fixture), ['run fixture-verify']);
  });

  it("rejects Node versions below Wrangler's supported minimum", () => {
    const fixture = createFixture({ nodeVersion: 'v22.18.0' });
    const result = runScript(fixture, ['build']);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Node\.js 22\.19\.0 or later/);
    assert.deepEqual(readCommands(fixture), []);
  });

  it('prints usage and exits with status 2 for unsupported actions', () => {
    const fixture = createFixture();
    const result = runScript(fixture, ['publish']);

    assert.equal(result.status, 2);
    assert.match(result.stderr, /Usage: .*\[all\|build\|deploy\]/);
    assert.deepEqual(readCommands(fixture), []);
  });
});

describe('docs Worker configuration', () => {
  it('uses the prerendered docs output with an explicit SPA fallback', () => {
    const configSource = readFileSync(wranglerConfigPath, 'utf8');
    const config = JSON.parse(configSource.replace(/,\s*([}\]])/g, '$1'));

    assert.equal(config.assets.directory, './dist/apps/tailng-ui/docs/browser');
    assert.equal(config.assets.not_found_handling, 'single-page-application');
    assert.equal('main' in config, false);
    assert.equal('binding' in config.assets, false);
  });

  it('replaces the general cache policy for immutable JavaScript and CSS assets', () => {
    const headers = readFileSync(
      join(workspaceRoot, 'apps/tailng-ui/docs/public/_headers'),
      'utf8',
    );

    assert.match(headers, /\/\*\.css\n  ! Cache-Control\n  Cache-Control: .*immutable/);
    assert.match(headers, /\/\*\.js\n  ! Cache-Control\n  Cache-Control: .*immutable/);
  });
});
