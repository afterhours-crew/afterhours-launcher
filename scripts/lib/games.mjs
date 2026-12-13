// The games this launcher is built with (games/games.json), each game's
// build manifest (games/<id>/game.json), where a game's files are, and the
// files derived from the list (docs/GAME-MODULES.md). Pure helpers for
// scripts/games.mjs and the scripts that fetch, check and package servers;
// the Rust side reads the same files in src-tauri/src/pin.rs.
import { join } from "node:path";

export const GAMES_FILE = "games/games.json";
export const GAME_FILE = "game.json";

const GAME_ID = /^[a-z][a-z0-9]{0,31}$/;
const FILE_NAME = /^[A-Za-z0-9._-]{1,128}$/;

export function isGameId(text) {
  return typeof text === "string" && GAME_ID.test(text);
}

function plainName(name) {
  return typeof name === "string" && FILE_NAME.test(name) && name !== "." && name !== "..";
}

/**
 * An address the launcher fetches from or opens: https, or plain http only
 * to this PC, for a local host. The same rule as `is_web_url` in
 * src-tauri/src/pin.rs.
 */
export function isWebUrl(text) {
  if (typeof text !== "string" || text.length > 400 || !/^[\x21-\x7e]+$/.test(text)) return false;
  const found = /^(https?):\/\/([^/?#]*)/.exec(text);
  if (!found || found[2].includes("@")) return false;
  const authority = found[2];
  const host = authority.startsWith("[") ? `${authority.split("]")[0]}]` : authority.split(":")[0];
  if (host === "" || host === "[]") return false;
  return found[1] === "https" || ["127.0.0.1", "localhost", "[::1]"].includes(host);
}
/** A minisign public key as Tauri's updater takes one: base64, on one line. */
const PUBLIC_KEY = /^[A-Za-z0-9+/]{40,400}={0,2}$/;
const COMPONENT_KEYS = ["id", "name", "releases", "public_key"];

function parseComponent(game, component) {
  const where = `${GAMES_FILE}: ${game}`;
  if (typeof component !== "object" || component === null || Array.isArray(component)) {
    throw new Error(`${where}: each component must be an object.`);
  }
  const keys = Object.keys(component).sort().join();
  if (keys !== [...COMPONENT_KEYS].sort().join()) {
    throw new Error(
      `${where}: a component must have exactly the keys ${COMPONENT_KEYS.join(", ")}.`,
    );
  }
  const { id, name, releases, public_key } = component;
  if (!isGameId(id)) throw new Error(`${where}: ${JSON.stringify(id)} is not a component id.`);
  if (typeof name !== "string" || name.trim() === "" || name.length > 40) {
    throw new Error(`${where}: component ${id} needs a short name.`);
  }
  if (!isWebUrl(releases)) {
    throw new Error(
      `${where}: component ${id}'s releases must be an https address (plain http only to this PC).`,
    );
  }
  if (public_key !== null && (typeof public_key !== "string" || !PUBLIC_KEY.test(public_key))) {
    throw new Error(
      `${where}: component ${id}'s public_key must be null or a base64 minisign public key.`,
    );
  }
  return { id, name, releases, public_key };
}

/**
 * The games in `games/games.json`, in order: each game's id and its
 * components, which are the parts of it that are published and updated on
 * their own (its server): the address that describes each one's latest
 * release (`releases`, as GitHub's `releases/latest` does) and the key its updates must be signed with (`public_key`;
 * `null` while it only ever arrives with the launcher). Throws with the
 * reason.
 */
export function parseGames(text) {
  let list;
  try {
    list = JSON.parse(text);
  } catch (e) {
    throw new Error(`${GAMES_FILE} is not JSON: ${e.message}`);
  }
  const keys =
    typeof list === "object" && list !== null && !Array.isArray(list) ? Object.keys(list) : [];
  if (keys.join() !== "games" || !Array.isArray(list.games)) {
    throw new Error(`${GAMES_FILE} must hold one object with one key, games: a list of games.`);
  }
  const seen = new Set();
  return list.games.map((game) => {
    if (typeof game !== "object" || game === null || Array.isArray(game)) {
      throw new Error(`${GAMES_FILE}: each game must be an object with an id and its components.`);
    }
    const { id, discord, components, ...rest } = game;
    if (!isGameId(id)) {
      throw new Error(
        `${GAMES_FILE}: ${JSON.stringify(id)} is not a game id (a lowercase letter, then lowercase letters and digits).`,
      );
    }
    if (seen.has(id)) throw new Error(`${GAMES_FILE} lists ${id} twice.`);
    seen.add(id);
    if (Object.keys(rest).length > 0) {
      throw new Error(`${GAMES_FILE}: ${id} has an unknown key, ${Object.keys(rest)[0]}.`);
    }
    // The Discord application the game's presence shows as, as a string:
    // its id does not fit a JavaScript number. null for none; a list from
    // before the field (an older release's) has none.
    if (
      discord !== undefined &&
      discord !== null &&
      !(typeof discord === "string" && /^\d{17,20}$/.test(discord))
    ) {
      throw new Error(
        `${GAMES_FILE}: ${id}'s discord must be null or a Discord application id (its digits, as a string).`,
      );
    }
    if (!Array.isArray(components)) {
      throw new Error(`${GAMES_FILE}: ${id} needs components, a list (empty for none).`);
    }
    const parsed = components.map((component) => parseComponent(id, component));
    const ids = parsed.map((component) => component.id);
    if (new Set(ids).size !== ids.length) {
      throw new Error(`${GAMES_FILE}: ${id} lists a component twice.`);
    }
    return { id, discord: discord ?? null, components: parsed };
  });
}

/** The component of a game that is its bundled server. */
export const SERVER_COMPONENT = "server";

/** A game's build manifest: the server it bundles, or `null` for none. */
export function parseGame(text) {
  let game;
  try {
    game = JSON.parse(text);
  } catch (e) {
    throw new Error(`${GAME_FILE} is not JSON: ${e.message}`);
  }
  if (typeof game !== "object" || game === null || Array.isArray(game)) {
    throw new Error(`${GAME_FILE} must hold one object.`);
  }
  const extra = Object.keys(game).filter((key) => key !== "server");
  if (extra.length > 0) throw new Error(`${GAME_FILE}: unknown key ${extra[0]}.`);
  if (game.server === undefined || game.server === null) return { server: null };
  const { file, notices, ...rest } = game.server;
  if (Object.keys(rest).length > 0)
    throw new Error(`${GAME_FILE}: unknown key server.${Object.keys(rest)[0]}.`);
  if (!plainName(file) || !file.endsWith(".exe")) {
    throw new Error(`${GAME_FILE}: server.file must be a plain .exe file name.`);
  }
  if (!Array.isArray(notices) || !notices.every(plainName)) {
    throw new Error(`${GAME_FILE}: server.notices must be a list of plain file names.`);
  }
  return { server: { file, notices } };
}

export function gameDir(root, id) {
  return join(root, "games", id);
}

/** Where a game pins its server's release. */
export function pinPath(root, id) {
  return join(gameDir(root, id), "server-pin.json");
}

/** Where a game keeps its server's JSON schemas. */
export function schemasDir(root, id) {
  return join(gameDir(root, id), "schemas");
}

/** Where the types generated from those schemas go. */
export function typesDir(root, id) {
  return join(gameDir(root, id), "window", "api", "generated");
}

/**
 * A file of a game's server as it sits beside the launcher once installed,
 * and under `src-tauri/binaries` before bundling: forward slashes, relative.
 */
export function serverFile(id, name) {
  return `games/${id}/server/${name}`;
}

/** Where `pnpm sidecar` places a file of a game's server for bundling. */
export function placedPath(root, id, name) {
  return join(root, "src-tauri", "binaries", "games", id, "server", name);
}

const GENERATED = "Generated by `pnpm games` from games/games.json. Do not edit.";

/**
 * src/lib/games/registry.ts: the window's imports of each game's module.
 * Where each game's components come from it reads from games/games.json
 * itself, so that is said in one place only.
 */
export function registryTs(ids) {
  const imports = ids.map(
    (id) => `import { game as ${id} } from "../../../games/${id}/window/index";`,
  );
  return [
    `// ${GENERATED}`,
    "// The one place the window names its games (docs/GAME-MODULES.md).",
    "",
    'import type { ComponentSource, GameModule } from "./module";',
    'import index from "../../../games/games.json";',
    ...imports,
    "",
    `export const GAMES: readonly GameModule[] = [${ids.join(", ")}];`,
    "",
    "/** A game in games/games.json. */",
    "interface Listed {",
    "  id: string;",
    "  discord: string | null;",
    "  components: readonly {",
    "    id: string;",
    "    name: string;",
    "    releases: string;",
    "    public_key: string | null;",
    "  }[];",
    "}",
    "",
    "/**",
    " * Where each game's components come from, and the key their updates are",
    " * signed with: read from the list itself.",
    " */",
    "export const SOURCES: Readonly<Record<string, readonly ComponentSource[]>> = Object.fromEntries(",
    "  (index.games as readonly Listed[]).map((game) => [",
    "    game.id,",
    "    game.components.map(({ id, name, releases, public_key }) => ({",
    "      id,",
    "      name,",
    "      releases,",
    "      publicKey: public_key,",
    "    })),",
    "  ]),",
    ");",
    "",
    "/** The games with a Discord presence: a Discord application in the list. */",
    "export const PRESENCE: ReadonlySet<string> = new Set(",
    "  (index.games as readonly Listed[]).filter((game) => game.discord !== null).map((game) => game.id),",
    ");",
    "",
  ].join("\n");
}

/** src-tauri/src/games.rs: the backend's game modules and their registration. */
export function gamesRs(ids) {
  const modules = ids.flatMap((id) => [
    `#[path = "../../games/${id}/backend/mod.rs"]`,
    `pub mod ${id};`,
    "",
  ]);
  const plugins =
    ids.length === 0
      ? [
          "pub fn plugins(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {",
          "    builder",
          "}",
        ]
      : [
          "pub fn plugins(mut builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {",
          ...ids.map((id) => `    builder = builder.plugin(${id}::plugin());`),
          "    builder",
          "}",
        ];
  const entry = [
    "pub fn entry() -> bool {",
    ...ids.flatMap((id) => [`    if ${id}::entry() {`, "        return true;", "    }"]),
    "    false",
    "}",
  ];
  return [
    `// ${GENERATED}`,
    "// The one place the backend names its games (docs/GAME-MODULES.md).",
    "",
    ...modules,
    "/// Per-game adapters for importing an older installation.",
    "pub(crate) fn storage_adapters() -> &'static [&'static dyn crate::home::GameStorageAdapter] {",
    `    &[${ids.map((id) => `&${id}::Storage`).join(", ")}]`,
    "}",
    "",
    "/// Add each game's backend plugin to the application.",
    ...plugins,
    "",
    "/// Whether this process was started as a game's helper and has run as one.",
    ...entry,
    "",
  ].join("\n");
}

/**
 * src-tauri/tests/games.rs: the tests each game runs against the built
 * launcher (its `backend/tests/mod.rs`), for the games that have some.
 */
export function gamesTestsRs(ids) {
  return [
    `// ${GENERATED}`,
    "// Each game's tests of the built launcher (docs/GAME-MODULES.md).",
    ...ids.flatMap((id) => [
      "",
      `#[path = "../../games/${id}/backend/tests/mod.rs"]`,
      `mod ${id};`,
    ]),
    "",
  ].join("\n");
}

/**
 * src-tauri/capabilities/games.json: the window may call each game's plugin.
 * A component's release page is opened by the launcher itself, and only
 * when a check found it (`open_release_page`).
 */
export function capability(games) {
  return {
    $schema: "https://schema.tauri.app/config/2/capability",
    identifier: "games",
    description: `${GENERATED.slice(0, -1)}: the main window may call each game's backend plugin.`,
    windows: ["main"],
    permissions: games.map((game) => `${game.id}:default`),
  };
}

/**
 * src-tauri/tauri.windows.conf.json: the Windows build's settings, with no
 * game's server among its files. The rest of the file is kept.
 */
export function windowsConf(current, _games) {
  // No game's server ships with the launcher any more: a game's setup
  // downloads it. What earlier versions shipped is left out.
  const { externalBin: _beside, resources: _old, ...bundle } = current.bundle ?? {};
  return { ...current, bundle };
}

/** The derived files, by path from the repository root, for `games`. */
export const DERIVED = {
  registry: "src/lib/games/registry.ts",
  backend: "src-tauri/src/games.rs",
  tests: "src-tauri/tests/games.rs",
  capability: "src-tauri/capabilities/games.json",
  windows: "src-tauri/tauri.windows.conf.json",
};
