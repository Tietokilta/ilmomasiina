import { parse, SemVer } from "semver";
import z, { prettifyError, ZodError } from "zod";

import { PrereleaseType, UpdateCheckError } from "@tietokilta/ilmomasiina-models";
import * as packageJson from "../../package.json";
import config from "../config";

// Always trust package.json here, because customized versions will often run with
// e.g. Git commit hashes as process.env.VERSION, yet may wish to check against official
// releases.
export const currentVersion = packageJson.version;
const packageVersion = parse(currentVersion);

// Parse prerelease type from current version (v1.2.3-alpha.1 -> "alpha")
// eslint-disable-next-line no-nested-ternary
export const prereleaseType = packageVersion?.prerelease.length
  ? Object.values(PrereleaseType).includes(packageVersion.prerelease[0] as PrereleaseType)
    ? (packageVersion.prerelease[0] as PrereleaseType)
    : PrereleaseType.ALPHA // fallback for unknown types
  : null;

let updateAvailable: string | null = null;
let updateCheckError: UpdateCheckError | null = null;

export function getUpdateAvailable(): string | null {
  return updateAvailable;
}

export function getUpdateCheckError(): UpdateCheckError | null {
  return updateCheckError;
}

function shouldRecommendVersion(version: SemVer): boolean {
  // For those running alpha releases, always recommend upgrading.
  if (prereleaseType === PrereleaseType.ALPHA) return true;
  // For those running other prereleases, recommend up to beta/rc.
  if (prereleaseType)
    return (
      !version.prerelease.length ||
      version.prerelease[0] === PrereleaseType.BETA ||
      version.prerelease[0] === PrereleaseType.RC
    );
  // For stable releases, only recommend stable releases.
  return !version.prerelease.length;
}

/** Minimal Zod schema for GitHub tags API (or anything compatible). */
const githubTags = z.array(
  z.object({
    name: z.string(),
  }),
);

export default async function checkForUpdates() {
  if (!config.versionCheckUrl) return;

  if (!packageVersion) {
    updateCheckError = UpdateCheckError.INVALID_PACKAGE_VERSION;
    return;
  }

  // Fetch releases from GitHub API.
  let json: unknown;
  try {
    // For now, assume a latest release is always on the first page of results.
    // (GitHub API paginates at 30 items by default, and allows up to ?per_page=100.)
    const response = await fetch(config.versionCheckUrl);
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`);
    json = await response.json();
  } catch (err) {
    console.error(`Failed to fetch version check response: ${err}`);
    updateCheckError = UpdateCheckError.REQUEST_ERROR;
    return;
  }

  // Parse response. (Use Zod to be safe in case the user configures an incompatible URL.)
  let availableTags;
  try {
    availableTags = githubTags.parse(json);
  } catch (err) {
    console.error(`Failed to parse version check response:\n${prettifyError(err as ZodError)}`);
    updateCheckError = UpdateCheckError.INVALID_RESPONSE;
    return;
  }

  // Parse and filter to valid semver tags.
  const availableVersions = availableTags.map((tag) => parse(tag.name)).filter((ver) => ver != null);

  if (!availableVersions.length) {
    console.error("No valid semver versions found in version check response.");
    updateCheckError = UpdateCheckError.INVALID_VERSIONS;
    return;
  }

  const latestAvailableVersion = availableVersions
    // Filter versions based on prerelease policy
    .filter(shouldRecommendVersion)
    // Compare to current version
    .filter((ver) => ver.compare(packageVersion) > 0)
    // Find the latest version
    .sort((a, b) => -a.compare(b))[0];

  updateAvailable = latestAvailableVersion?.format() ?? null;
  updateCheckError = null;
}
