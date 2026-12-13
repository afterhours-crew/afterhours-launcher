import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sha256, SIDECAR_TARGET } from "./pin.mjs";
import {
  previewBundleConfig,
  previewPortableLayout,
  validatePreviewServer,
} from "./preview-package.mjs";

describe("explicit preview package", () => {
  const repository = "afterhours-crew/afterhours-2015";
  const server = {
    file: "Afterhours2015Server.exe",
    notices: ["LICENSE", "THIRD-PARTY-NOTICES.txt", "build-info.json"],
  };
  const bytes = Buffer.from("constructed server package");
  const revision = "1".repeat(40);
  const good = {
    dirty_source: false,
    target: SIDECAR_TARGET,
    revision,
    release: "test-prologue",
    executable_sha256: sha256(bytes),
    source: `https://github.com/afterhours-crew/afterhours-2015/tree/${revision}`,
  };
  it("refuses changed bytes, dirty sources and unrelated provenance", () => {
    expect(() => validatePreviewServer(good, bytes, repository)).not.toThrow();
    expect(() => validatePreviewServer(good, Buffer.from("changed"), repository)).toThrow();
    // A package of another game's server is not this game's.
    expect(() => validatePreviewServer(good, bytes, "someone/kart-server")).toThrow();
    for (const patch of [
      { dirty_source: true },
      { target: "another-target" },
      { revision: "missing" },
      { release: "development" },
      { source: "https://example.com/unrelated" },
    ]) {
      expect(() => validatePreviewServer({ ...good, ...patch }, bytes, repository)).toThrow();
    }
  });
  it("bundles only the explicit server and its notices without changing the pin", () => {
    const config = previewBundleConfig("C:/test package/input", "nfs16", server);
    expect(config.bundle.externalBin).toBeUndefined();
    // Only the candidate's files go in, in the game's folder.
    expect(config.bundle.resources["C:/test package/input/Afterhours2015Server.exe"]).toBe(
      "games/nfs16/server/Afterhours2015Server.exe",
    );
    expect(config.bundle.resources["C:/test package/input/build-info.json"]).toBe(
      "games/nfs16/server/build-info.json",
    );
    expect(Object.keys(config)).toEqual(["bundle"]);
    expect(Object.values(config.bundle.resources)).toEqual(
      [server.file, ...server.notices].map((name) => `games/nfs16/server/${name}`),
    );
    // The launcher's own installer ships no server to take out.
    const windows = JSON.parse(
      readFileSync(resolve(import.meta.dirname, "../../src-tauri/tauri.windows.conf.json")),
    );
    expect(windows.bundle.resources).toBeUndefined();
  });
  it("ships the candidate in the portable ZIP and rejects replaced candidate bytes", () => {
    const options = {
      root: "/checkout",
      exe: "/built/launcher.exe",
      input: "/candidate/input",
      info: good,
      bytes,
      id: "nfs16",
      server,
      repository,
    };
    const layout = previewPortableLayout(options);
    expect(layout.map((file) => file.to)).toEqual([
      "Afterhours2015Launcher.exe",
      "portable.txt",
      "LICENSE",
      "games/nfs16/server/Afterhours2015Server.exe",
      "games/nfs16/server/LICENSE",
      "games/nfs16/server/THIRD-PARTY-NOTICES.txt",
      "games/nfs16/server/build-info.json",
    ]);
    expect(layout[3].from.replaceAll("\\", "/")).toBe("/candidate/input/Afterhours2015Server.exe");
    expect(layout[3].sha256).toBe(good.executable_sha256);
    expect(layout[1].from.replaceAll("\\", "/")).toBe("/checkout/packaging/preview-portable.txt");
    expect(layout[6].from.replaceAll("\\", "/")).toBe("/candidate/input/build-info.json");
    expect(() =>
      previewPortableLayout({ ...options, bytes: Buffer.from("wrong server") }),
    ).toThrow();
  });
  it("gives preview users instructions for their actual update and data settings", () => {
    const root = resolve(import.meta.dirname, "../..");
    const marker = readFileSync(resolve(root, "packaging/preview-portable.txt"), "utf8");
    const config = JSON.parse(readFileSync(resolve(root, "packaging/prologue-preview.json")));
    expect(marker).toContain("Afterhours2015Launcher.exe");
    expect(marker).toContain("Afterhours2015Server.exe");
    expect(marker).toContain("AfterhoursData beside the launcher");
    expect(marker).toContain("automatic updates disabled");
    expect(config.plugins.updater.endpoints).toEqual([]);
  });
});
