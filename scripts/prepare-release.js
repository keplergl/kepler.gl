// SPDX-License-Identifier: MIT
// Copyright contributors to the kepler.gl project

const {execFileSync} = require('child_process');
const fs = require('fs');
const path = require('path');

const usage = 'Usage: yarn release:prepare <version> (example: 3.3.0-alpha.23)';
// Lerna strips +build metadata, while bump-version keeps it in the root manifest.
// Reject it here so root and workspace versions cannot diverge for that input.
const versionPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([\da-zA-Z-]+(?:\.[\da-zA-Z-]+)*))?$/;

function isVersion(value) {
  const match = typeof value === 'string' && value.match(versionPattern);
  return Boolean(
    match &&
      match[0] === value &&
      (!match[4] || !match[4].split('.').some(part => /^0\d+$/.test(part)))
  );
}

// The changelog and release branch both come from HEAD, so a stale checkout or an old
// squash-merged release branch would omit merged commits and conflict with master.
// Uncommitted changes are allowed because the release commit includes them.
function assertAtLatestMaster(git) {
  try {
    git(['fetch', '--quiet', 'origin', '+refs/heads/master:refs/remotes/origin/master']);
  } catch (error) {
    throw new Error(`Could not fetch origin/master to check the current commit. ${error.message}`);
  }
  const [ahead, behind] = git([
    'rev-list',
    '--left-right',
    '--count',
    'HEAD...refs/remotes/origin/master'
  ])
    .trim()
    .split(/\s+/)
    .map(Number);
  if (ahead || behind) {
    const branch = git(['branch', '--show-current']).trim() || 'detached HEAD';
    // Pulling keeps unpushed commits on master, so the retry would fail again.
    const fix =
      branch === 'master' && ahead
        ? 'Run git switch --detach origin/master, then retry. Your unpushed commits stay on master.'
        : 'Run git switch master && git pull, then retry.';
    throw new Error(
      `The current commit (${branch}) is not at the latest origin/master: ${behind} behind, ${ahead} ahead. ` +
        `Releases must be prepared from up-to-date master. ${fix}`
    );
  }
}

function prepareRelease(
  version,
  {repoRoot = path.resolve(__dirname, '..'), date = new Date()} = {}
) {
  // The existing bump script uses a shell command, so accept only exact versions.
  if (!isVersion(version)) {
    throw new Error(`Expected an exact semantic version without build metadata. ${usage}`);
  }

  const changelogPath = path.join(repoRoot, 'CHANGELOG.md');
  const changelog = fs.readFileSync(changelogPath, 'utf8');
  const sections = [...changelog.matchAll(/^## \[([^\]]+)\]/gm)];
  if (!sections.length || !isVersion(sections[0][1])) {
    throw new Error('CHANGELOG.md must start its release history with a version heading.');
  }
  if (sections.some(section => section[1] === version)) {
    throw new Error(`CHANGELOG.md already contains version ${version}.`);
  }

  const git = args => execFileSync('git', args, {cwd: repoRoot, encoding: 'utf8', stdio: 'pipe'});
  assertAtLatestMaster(git);

  const previousVersion = sections[0][1];
  const tag = `v${previousVersion}`;
  let baseline;
  try {
    baseline = git(['rev-parse', '--verify', `refs/tags/${tag}^{commit}`]).trim();
  } catch {
    throw new Error(`Missing release tag ${tag}. Run git fetch --tags before preparing a release.`);
  }
  const commits = git(['log', '--format=- %h %s', `${baseline}..HEAD`]).trimEnd();
  if (!commits) {
    throw new Error(`No commits since ${tag}; there is nothing to add to the changelog.`);
  }
  const month = date.toLocaleString('en-US', {month: 'short'});
  const heading = `## [${version}] - ${month} ${date.getDate()} ${date.getFullYear()}`;
  const insertion = sections[0].index;
  const updated = `${changelog.slice(0, insertion)}${heading}\n\n${commits}\n\n${changelog.slice(
    insertion
  )}`;
  const workflowPath = path.join(repoRoot, '.github/workflows/npmpublish-manual.yml');
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  const defaultPattern = /^([ \t]+default: )\S+( # Updated by release:prepare\.)$/gm;
  if ([...workflow.matchAll(defaultPattern)].length !== 1) {
    throw new Error(
      'Expected one marked version default in .github/workflows/npmpublish-manual.yml.'
    );
  }

  const options = {cwd: repoRoot, stdio: 'inherit'};
  console.log(`Preparing ${version} with commits since ${tag}...`);
  execFileSync('yarn', ['bump-version', version], options);
  fs.writeFileSync(changelogPath, updated);
  fs.writeFileSync(
    workflowPath,
    workflow.replace(defaultPattern, (_, prefix, suffix) => `${prefix}${version}${suffix}`)
  );
  console.log('Running release checks...');
  try {
    execFileSync('yarn', ['release:check'], options);
  } catch {
    throw new Error(
      'Release checks failed. Prepared changes are preserved. Fix the errors, then run yarn release:check.'
    );
  }

  const branch = `chore/${version}`;
  if (git(['branch', '--show-current']).trim() !== branch) {
    execFileSync('git', ['switch', '-c', branch], options);
  }
  execFileSync('git', ['add', '--all'], options);
  execFileSync('git', ['commit', '--signoff', '-m', `chore: ${version}`], options);
  execFileSync('git', ['push', '--set-upstream', 'origin', branch], options);
  execFileSync(
    'gh',
    [
      'pr',
      'create',
      '--repo',
      'keplergl/kepler.gl',
      '--base',
      'master',
      '--head',
      branch,
      '--draft',
      '--title',
      `chore(release): prepare ${version}`,
      '--body',
      `Prepare ${version} for publication. Both yarn release:check dry runs passed. Please review the version updates, changelog and publisher default.`,
      '--reviewer',
      'lixun910'
    ],
    options
  );
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 1 && ['--help', '-h'].includes(args[0])) {
    console.log(usage);
    console.log('Run from up-to-date master: HEAD must match the latest origin/master.');
    console.log('Uses the first CHANGELOG.md release heading and its local v<version> Git tag.');
    console.log('Use an authenticated GitHub CLI (gh). The release commit includes local changes.');
    console.log(
      'After yarn release:check passes, pushes chore/<version> and opens a draft PR for lixun910.'
    );
  } else {
    try {
      if (args.length !== 1) throw new Error(usage);
      prepareRelease(args[0]);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}

module.exports = {prepareRelease};
