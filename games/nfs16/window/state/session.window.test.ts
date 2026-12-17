import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliResult, GameInfo, Status } from "../api/types";
import { emptySettings } from "../api/types";
import { sampleHosting } from "./sample";

// The session store as the desktop window runs it: Tauri is there, and the
// Rust side answers through these stand-ins.
const mocks = vi.hoisted(() => ({
  status: null as unknown,
  capabilities: [] as string[] | null,
  connectSession: vi.fn(async () => true),
  startSession: vi.fn(async () => null),
  settings: {} as Record<string, unknown>,
  handlers: null as null | Record<string, (...args: unknown[]) => void>,
}));

vi.mock("$lib/api/tauri", () => ({ inTauri: true }));

vi.mock("../api/tauri", () => ({
  api: {
    getSettings: async () => ({ ...emptySettings(), ...mocks.settings }),
    saveSettings: async (next: unknown) => next,
    startSession: (...args: unknown[]) => mocks.startSession(...(args as [])),
    info: async () =>
      ({
        server: { path: "Afterhours.exe", capabilities: mocks.capabilities },
      }) as unknown as GameInfo,
    sessionStatus: async (): Promise<CliResult> => ({ kind: "ok", value: mocks.status }),
    connectSession: () => mocks.connectSession(),
  },
  onSessionEvents: async (handlers: Record<string, (...args: unknown[]) => void>) => {
    mocks.handlers = handlers;
    return () => {};
  },
  statusFromResult: (result: CliResult) =>
    result.kind === "ok" ? ((result.value as { session: Status | null }).session ?? null) : null,
}));

const { Session } = await import("./session.svelte");

beforeEach(() => {
  mocks.connectSession.mockClear();
  mocks.startSession.mockClear();
  mocks.settings = {};
  mocks.handlers = null;
});

describe("opening the window", () => {
  it("follows a session still running through its API", async () => {
    mocks.capabilities = ["events", "api"];
    mocks.status = { version: 1, session: sampleHosting(false) };
    const session = new Session();
    await session.load();
    expect(mocks.connectSession).toHaveBeenCalledTimes(1);
    expect(session.adopted).toBe(true);
    expect(session.status?.state).toBe("ready");
  });

  it("connects to nothing when no session runs or the server has no API", async () => {
    mocks.capabilities = ["events", "api"];
    mocks.status = { version: 1, session: { ...sampleHosting(false), state: "finished" } };
    await new Session().load();
    mocks.capabilities = ["events"];
    mocks.status = { version: 1, session: sampleHosting(false) };
    await new Session().load();
    expect(mocks.connectSession).not.toHaveBeenCalled();
  });
});

describe("closing the window", () => {
  it("says the server is stopping, and why the window stayed open if it did not", async () => {
    mocks.capabilities = ["api"];
    mocks.status = { version: 1, session: null };
    const session = new Session();
    await session.load();
    expect(session.closing).toBe(false);
    mocks.handlers!.closing!();
    expect(session.closing).toBe(true);
    mocks.handlers!.closeFailed!("Your server did not stop in time.");
    expect(session.closing).toBe(false);
    expect(session.error).toBe("Your server did not stop in time.");
  });
});

// Reset, Restore and Save a Copy stop the launcher's own idle server to have
// the save to themselves, and a profile switch does before it happens.
describe("hosting again after the server was stopped for a moment", () => {
  const hosting = async () => {
    mocks.capabilities = ["api"];
    mocks.settings = { first_run_done: true, game_dir: "C:/Games/NFS16" };
    mocks.status = { version: 1, session: sampleHosting(false) };
    const session = new Session();
    await session.load();
    session.running = true;
    mocks.startSession.mockClear();
    return session;
  };

  // Spec: GUI-SAV-004 (partly: the idle server comes back after the change)
  it("starts the server once its process has ended", async () => {
    const session = await hosting();
    mocks.status = { version: 1, session: { ...sampleHosting(false), state: "finished" } };
    const resumed = session.resumeHost();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(mocks.startSession).not.toHaveBeenCalled();
    mocks.handlers!.exit!({ code: 0 });
    await resumed;
    expect(mocks.startSession).toHaveBeenCalledOnce();
    expect(mocks.startSession.mock.calls[0]).toContain("serve");
  });

  it("leaves a server that kept running, and one on another PC, alone", async () => {
    const session = await hosting();
    await session.resumeHost();
    mocks.status = { version: 1, session: null };
    session.settings = { ...session.settings, server: { url: "http://192.0.2.1:1", token: "" } };
    await session.resumeHost();
    expect(mocks.startSession).not.toHaveBeenCalled();
  });
});
