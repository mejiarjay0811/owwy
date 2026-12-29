import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * The version lives in three files, and all three are read by somebody.
 *
 * `APP_VERSION` is what Settings and About show — it is the number a person
 * quotes when they report something. `versionName` is what Google Play puts
 * on the listing, and `MARKETING_VERSION` is what the App Store shows and
 * what Xcode writes into `CFBundleShortVersionString`. Nothing links them,
 * so a release bump is three edits, and forgetting one leaves the app
 * claiming a version the store disagrees with. That is a confusing bug to
 * chase from a support email, and a silent one: everything still builds.
 *
 * These read the real files rather than a copied constant, because a copy
 * would be a fourth place to forget.
 */

const root = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const read = (p: string) => readFileSync(root(p), "utf8");

const SEMVER = /^\d+\.\d+\.\d+$/;

function appVersion(): string {
  const m = /export const APP_VERSION = "([^"]+)"/.exec(read("lib/app-info.ts"));
  if (!m) throw new Error("no APP_VERSION in lib/app-info.ts");
  return m[1];
}

function androidVersionName(): string {
  const m = /^\s*versionName\s+"([^"]+)"/m.exec(read("android/app/build.gradle"));
  if (!m) throw new Error("no versionName in android/app/build.gradle");
  return m[1];
}

function iosMarketingVersions(): string[] {
  const out = [...read("ios/App/App.xcodeproj/project.pbxproj").matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) =>
    m[1].trim(),
  );
  if (!out.length) throw new Error("no MARKETING_VERSION in the Xcode project");
  return out;
}

describe("the version is the same number everywhere", () => {
  it("reads as a three-part version in the app itself", () => {
    expect(appVersion()).toMatch(SEMVER);
  });

  it("matches the package the app is built from", () => {
    // Not shown to anyone, but it is the number `npm` and the build logs
    // print, so leaving it behind makes a release harder to identify later.
    expect(JSON.parse(read("package.json")).version).toBe(appVersion());
  });

  it("matches on Google Play", () => {
    expect(androidVersionName()).toBe(appVersion());
  });

  it("matches on the App Store, in every build configuration", () => {
    // Debug and Release each carry their own copy, and Xcode will happily
    // let them drift. `1.0` and `1.0.0` are different strings to the store.
    const versions = iosMarketingVersions();
    expect(new Set(versions).size).toBe(1);
    for (const v of versions) expect(v).toBe(appVersion());
  });

  it("gives each store a whole-number build to count up from", () => {
    // Play rejects an upload whose versionCode is not higher than the last;
    // App Store Connect does the same with the build number. Both must be
    // integers, so a typo like `1.0` here fails at upload, not at build.
    // Anchored to the line: the comment just above it in build.gradle says the
    // word "versionCode" too, and an unanchored match reads that instead.
    const code = /^\s*versionCode\s+(\S+)/m.exec(read("android/app/build.gradle"))?.[1];
    expect(code).toMatch(/^\d+$/);
    expect(Number(code)).toBeGreaterThanOrEqual(1);

    const builds = [...read("ios/App/App.xcodeproj/project.pbxproj").matchAll(/CURRENT_PROJECT_VERSION = ([^;]+);/g)].map(
      (m) => m[1].trim(),
    );
    expect(builds.length).toBeGreaterThan(0);
    for (const b of builds) expect(b).toMatch(/^\d+$/);
  });
});
