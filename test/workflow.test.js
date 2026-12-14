'use strict';

// The release workflow runs small scripts as  node -e '…'  in bash: a single quote inside one ends
// the script early (it then does nothing and the step fails later). 0.5.0-beta.1 lost its release
// notes to an apostrophe in a comment.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('release workflow: no single quotes inside node -e scripts', () => {
  const y = fs.readFileSync(path.join(__dirname, '..', 'ci', 'release.yml'), 'utf8').replace(/\r/g, '');
  const blocks = [...y.matchAll(/node -e '\n([\s\S]*?)\n\s*'(?= |\n|$)/g)].map((m) => m[1]);
  assert.ok(blocks.length >= 2, 'found the scripts');
  for (const b of blocks) {
    const bad = b.split('\n').filter((l) => l.includes("'"));
    assert.deepStrictEqual(bad, [], 'single quote in a node -e script');
  }
});

// release.ps1 copies ci/release.yml over .github/workflows/release.yml before each release, so the
// two must match: an edit to only one of them is lost (or undone) at the next release.
test('release workflow: ci/release.yml and .github/workflows/release.yml are the same', () => {
  const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8').replace(/\r/g, '');
  assert.strictEqual(read('ci', 'release.yml'), read('.github', 'workflows', 'release.yml'));
});

// The fork publishes its own releases: the updater, the release notes and the artifact names must
// all point at the fork, or installed copies look for updates in the wrong place.
test('release: publishes to the fork with the fork\'s file names', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const pub = pkg.build.publish[0];
  assert.strictEqual(`${pub.owner}/${pub.repo}`, 'drunkbad/poe2-upgrade-checker');
  assert.ok(!/-/.test(pkg.version), 'a version with a hyphen is published as a beta');
  const y = fs.readFileSync(path.join(__dirname, '..', 'ci', 'release.yml'), 'utf8');
  for (const t of [pkg.build.nsis.artifactName, pkg.build.portable.artifactName]) {
    const stem = t.replace(/\$\{version\}.*$/, '');
    assert.ok(y.includes(stem + '" + v + "'), `release notes name ${stem}<version>`);
  }
  assert.ok(y.includes(pkg.build.linux.artifactName), `release notes name ${pkg.build.linux.artifactName}`);
});
