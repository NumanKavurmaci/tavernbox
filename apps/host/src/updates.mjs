import { readFileSync } from 'node:fs';

const REPOSITORY = 'NumanKavurmaci/tavernbox';
const RELEASES = `https://api.github.com/repos/${REPOSITORY}/releases?per_page=20`;

/** The number of a version: 1.0.14-alpha. Nothing else is taken from a release, so nothing else can reach the page or the browser. */
const VERSION = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})(?:-(alpha|beta))?$/;
const STAGES = ['alpha', 'beta', undefined];

const parts = (version) => {
  const [, major, minor, patch, stage] = VERSION.exec(version) ?? [];
  return major === undefined ? undefined : [Number(major), Number(minor), Number(patch), STAGES.indexOf(stage)];
};

/** Below zero when `a` is the older one. An alpha comes before the beta of the same number, and that before the finished version. */
export function compareVersions(a, b) {
  const [left, right] = [parts(a), parts(b)];
  if (!left || !right) return 0;
  const at = left.findIndex((value, index) => value !== right[index]);
  return at === -1 ? 0 : left[at] - right[at];
}

/** The version this copy of the game is. */
export const gameVersion = (project) => JSON.parse(readFileSync(project.path('package.json'), 'utf8')).version;

export const releasePage = (version) => `https://github.com/${REPOSITORY}/releases/tag/v${version}`;

/** The form for reporting a mistake (.github/ISSUE_TEMPLATE/bug_report.yml), with the version filled in. */
export const issuePage = (version) => `https://github.com/${REPOSITORY}/issues/new?${new URLSearchParams({ template: 'bug_report.yml', version })}`;

/** Looks now and then whether a newer version came out. It only tells; the host downloads it. */
export class Updates {
  constructor(project, env, { ask = fetch } = {}) {
    this.project = project;
    this.env = env;
    this.ask = ask;
    /** The newest version, when it is newer than this one. */
    this.newer = null;
  }

  /** UPDATE_CHECK=off in .env keeps the panel from asking GitHub. */
  isOn() {
    return this.env.values().UPDATE_CHECK?.trim().toLowerCase() !== 'off';
  }

  async look() {
    if (!this.isOn()) return;
    try {
      const answer = await this.ask(RELEASES, { headers: { accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15_000) });
      if (!answer.ok) return;
      const versions = (await answer.json()).filter(({ draft }) => !draft).map(({ tag_name: tag }) => String(tag)).filter((tag) => VERSION.test(tag)).map((tag) => tag.replace(/^v/, ''));
      const newest = versions.sort(compareVersions).at(-1);
      this.newer = newest && compareVersions(newest, gameVersion(this.project)) > 0 ? newest : null;
    } catch {
      // Without the internet there is nothing to tell.
    }
  }
}
