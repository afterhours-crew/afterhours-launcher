// Sample records for the tests and for the browser preview's `?sample`
// mode. Every record here is made up and typed against the generated
// contract types; src/lib/state/sample.test.ts validates them against
// schemas/ so they cannot drift from the server's shapes. The desktop
// window never shows them: it reads the bundled server, and a screen whose
// capability is missing gives one note instead.

import type {
  Car,
  MapCar,
  MapFeed,
  MapImagesReport,
  ModFile,
  ModsReport,
  Preflight,
  Profile,
  ProfileList,
  SessionFileText,
  SessionList,
  SettingsReport,
  Status,
  StoryReport,
  VersionReport,
} from "../api/types";

export const SAMPLE_VERSION: VersionReport = {
  version: 1,
  program: "Afterhours",
  program_version: "0.0.0",
  release: "development",
  revision: null,
  launcher_version: "0.0.0",
  os: "windows",
  game_launch: true,
  records: { profile: 1, "profile-list": 1, sessions: 1, status: 1, version: 1 },
  capabilities: [
    "profile",
    "story",
    "story-preview",
    "sessions",
    "events",
    "play",
    "car-images",
    "world-settings",
    "map-images",
    "map-feed",
    "api",
    "save-data",
    "profile-saves",
  ],
};

/**
 * Made-up story state for the development preview; never a gameplay claim.
 * IDs are decimal strings like the server's objective IDs, so previews pass
 * the editor's checks.
 */
const STORY_STEPS = [
  ["101", "Drive to the club"],
  ["102", "Choose your first car"],
  ["103", "House Calls"],
  ["104", "Diner Dash"],
  ["105", "Back to the garage"],
  ["after-intro", "Prologue complete"],
] as const;

/**
 * `story --json` at one saved position. `progress` has three objectives
 * played (or `done` of them, for the live preview, where 6 completes the
 * prologue); `fresh` none; `done` all played; `skipped` the first three
 * played and the rest set in the launcher; `older` all complete in a save
 * without gameplay receipts. Labels are the proposed player-facing names.
 */
export function sampleStory(variant: string | null, done?: number): StoryReport {
  const kind = variant ?? "progress";
  const count =
    kind === "fresh"
      ? 0
      : kind === "progress"
        ? Math.min(STORY_STEPS.length, done ?? 3)
        : STORY_STEPS.length;
  const current = Math.min(count, STORY_STEPS.length - 1);
  const complete = count === STORY_STEPS.length;
  return {
    version: 1,
    account_id: "0123456789abcdef0123456789abcdef",
    generation: String(42 + count),
    current_checkpoint: STORY_STEPS[current]![0],
    intro_completed: complete,
    session_running: done !== undefined && !complete,
    can_edit: false,
    warnings: ["Story checkpoint editing awaits playable prologue integration."],
    checkpoints: STORY_STEPS.map(([id, label], i) => {
      const completed = i < count;
      return {
        id,
        label,
        active: i === current,
        completed,
        played: completed && kind !== "older" && !(kind === "skipped" && i >= 3),
        edited: completed && kind === "skipped" && i >= 3,
        existing: completed && kind === "older",
        reward_claimed: completed && i === 1,
        selectable: false,
      };
    }),
  };
}

export const SAMPLE_STORY: StoryReport = sampleStory("progress");

/** The first cars a skip past the car choice offers (`story-preview` `starters`). */
export function sampleStarters() {
  return [
    ["592ac0f528a4f4a56d80ff6c290f2f54", "Subaru BRZ Premium"],
    ["cdb48f852999625a8cfe5bab8332df47", "Ford Mustang Foxbody (1990)"],
    ["0b18c9413a0f38f4815a80342a62dc4e", "Honda Civic Type-R (2000)"],
  ].map(([id, name]) => ({ id: id!, name: name!, image: images(id!, ["large"]) }));
}

/** Where `map-images` writes the decoded world map, for the current content. */
export const SAMPLE_MAP_DIR =
  "C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data\\artifacts\\content\\map-images\\5a3b1e0c";

/**
 * `map-images --json` for the supported build's layout. The preview draws a
 * made-up grid map for its tiles; no game art.
 */
export const SAMPLE_MAP: MapImagesReport = {
  version: 1,
  directory: SAMPLE_MAP_DIR,
  fingerprint: "5a3b1e0c".repeat(8),
  game_directory: "C:\\Program Files\\EA Games\\Need for Speed",
  built: false,
  asset: "UI/Menu/WorldMapTiledTexture",
  tile_size: 256,
  full_size: 16384,
  file_pattern: "{level}-{column}-{row}.png",
  levels: [
    { level: 1, tiles_per_side: 32, size: 8192, tiles: 1024 },
    { level: 2, tiles_per_side: 16, size: 4096, tiles: 256 },
    { level: 3, tiles_per_side: 8, size: 2048, tiles: 64 },
  ],
  world: { min_x: -8192, min_z: -8192, max_x: 8192, max_z: 8192 },
  files: 1344,
  formats: { BC3_UNORM: 1344 },
  missing: [],
  warnings: [],
};

/** Heading of a move by (dx, dz): degrees clockwise from up the map, to a tenth. */
function headingOf(dx: number, dz: number): number {
  const degrees = Math.round(((Math.atan2(dx, -dz) * 180) / Math.PI) * 10) / 10;
  return ((degrees % 360) + 360) % 360;
}

const cm = (metres: number) => Math.round(metres * 100) / 100;

/** A point `distance` metres round a rectangle of roads, and its direction. */
function round(
  corners: readonly (readonly [number, number])[],
  distance: number,
): { x: number; z: number; dx: number; dz: number; side: number } {
  const sides = corners.map((from, i) => {
    const to = corners[(i + 1) % corners.length]!;
    return { from, to, length: Math.hypot(to[0] - from[0], to[1] - from[1]) };
  });
  const perimeter = sides.reduce((sum, side) => sum + side.length, 0);
  let left = ((distance % perimeter) + perimeter) % perimeter;
  for (const [i, side] of sides.entries()) {
    if (left <= side.length || i === sides.length - 1) {
      const dx = (side.to[0] - side.from[0]) / side.length;
      const dz = (side.to[1] - side.from[1]) / side.length;
      return { x: side.from[0] + dx * left, z: side.from[1] + dz * left, dx, dz, side: i };
    }
    left -= side.length;
  }
  throw new Error("unreachable");
}

/** The block the sample driver laps: the sample map has a road every 1024 m. */
const DRIVER_BLOCK = [
  [-1024, -1024],
  [2048, -1024],
  [2048, 2048],
  [-1024, 2048],
] as const;
const DRIVER_SPEED = 80;
const RING = { inner: 300, outer: 450 };

/**
 * `?sample`: frame `frame` of a made-up `map-feed` stream, four a second.
 * The driver laps a block of the sample map's roads; traffic runs along
 * the driver's road within the spawn ring, appearing at its edge under a
 * new id and clearing at the other, as the server's do; three rivals lap
 * blocks of their own, one without a heading (the server's simulation of a
 * racer without a car). Pure, so tests can check every frame's shape.
 */
export function sampleMapFrame(frame: number): MapFeed {
  const t = frame / 4;
  const travelled = t * DRIVER_SPEED;
  const at = round(DRIVER_BLOCK, travelled);
  const lap = Math.floor(travelled / (4 * 3072));
  const leg = lap * 4 + at.side;
  const traffic: MapCar[] = [];
  for (let i = 0; i < 10; i += 1) {
    // Even cars overtake on the driver's side; odd ones come the other way.
    const oncoming = i % 2 === 1;
    const relative = oncoming ? DRIVER_SPEED + 14 + i : 6 + i;
    const run = (i * 157 + relative * t) % (RING.outer * 2);
    const wraps = Math.floor((i * 157 + relative * t) / (RING.outer * 2));
    const along = oncoming ? RING.outer - run : run - RING.outer;
    const lane = oncoming ? -4 : 4;
    traffic.push({
      id: 1 + i + 16 * (wraps + 100_000 * leg),
      x: cm(at.x + at.dx * along - at.dz * lane),
      y: 12,
      z: cm(at.z + at.dz * along + at.dx * lane),
      heading: oncoming ? headingOf(-at.dx, -at.dz) : headingOf(at.dx, at.dz),
    });
  }
  traffic.sort((a, b) => a.id - b.id);
  const rivals: MapCar[] = [
    { block: [-5120, -4096, -2048, -1024], speed: 55, heading: true },
    { block: [3072, -5120, 6144, -2048], speed: 48, heading: true },
    { block: [1024, 4096, 5120, 6144], speed: 40, heading: false },
  ].map((rival, i) => {
    const [x0, z0, x1, z1] = rival.block as [number, number, number, number];
    const where = round(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ],
      t * rival.speed + i * 900,
    );
    return {
      id: i + 1,
      x: cm(where.x),
      y: 10,
      z: cm(where.z),
      heading: rival.heading ? headingOf(where.dx, where.dz) : null,
    };
  });
  return {
    version: 1,
    utc: new Date(Date.UTC(2026, 9, 20, 12, 0, 0) + frame * 250).toISOString().slice(0, 19) + "Z",
    event: "map-feed",
    frame,
    skipped: 0,
    worlds: [
      {
        connection: 1,
        persona_id: SAMPLE_PROFILE.identity!.persona_id,
        world_ms: 1_000 + frame * 250,
        drivers: [
          {
            participant: 1,
            x: cm(at.x),
            y: 12.35,
            z: cm(at.z),
            heading: headingOf(at.dx, at.dz),
            speed: DRIVER_SPEED,
          },
        ],
        traffic,
        rivals,
        traffic_ring: { ...RING },
        omitted: 0,
      },
    ],
  };
}

/** `settings --json` before anything was saved: original traffic and rivals. */
export const SAMPLE_SETTINGS: SettingsReport = {
  version: 1,
  traffic_percent: 100,
  rival_limit: null,
  max_traffic_percent: 300,
  max_rivals: 15,
  rivals_above_original: true,
  live: true,
  file: "C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data\\settings.json",
  saved: false,
};

/**
 * A `serve` session the window started, hosting without a game; with
 * `game`, a game started in it by `play` is running.
 */
export function sampleHosting(game: boolean): Status {
  return {
    version: 1,
    id: "5e55a0f1c2b3d4e5f60718293a4b5c6d",
    action: "serve",
    game_running: game,
    utc: "2026-10-19T12:00:00Z",
    state: "ready",
    message: game ? "Routing applied; the game is connected." : "Server listening.",
    worker_pid: 4242,
    game_pid: game ? 4244 : null,
    server_pid: 4243,
  };
}

const ACCOUNT = "0f1e2d3c4b5a69788796a5b4c3d2e1f0";

/** Where `car-images` writes the decoded pictures, for the current content. */
export const SAMPLE_CAR_IMAGES =
  "C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data\\artifacts\\content\\car-images\\5a3b1e0c";

/** Made-up image records: the preview draws a sample tile for each path. */
function images(id: string, sizes: ("medium" | "large")[]): Car["image"] {
  const one = (size: "medium" | "large") =>
    sizes.includes(size)
      ? {
          path: `${SAMPLE_CAR_IMAGES}\\${id}-${size}.png`,
          file: `car-images/f00d/${id}-${size}.png`,
          width: size === "medium" ? 256 : 512,
          height: size === "medium" ? 256 : 512,
          source_format: "BC1_UNORM",
        }
      : null;
  return sizes.length === 0 ? null : { medium: one("medium"), large: one("large") };
}
const SAVE_PATH = `C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data\\artifacts\\account\\${ACCOUNT}.sqlite`;

/** A car with its localized `name` (null when it did not resolve) and blueprint `label`. */
function car(
  id: string,
  name: string | null,
  label: string | null,
  location: Car["location"],
  slot: number | null,
  installed: number,
  spare: number,
  price: number,
  sizes: ("medium" | "large")[] = ["medium", "large"],
): Car {
  return {
    id,
    image: images(id, sizes),
    definition: id.padStart(32, "a").slice(0, 32),
    name,
    names: name ? { long: name, medium: name, short: name.replace(/ \(\d{4}\)$/, "") } : null,
    vehicle: label
      ? {
          blueprint: `Vehicles/${label.replace(/ /g, "_")}`,
          asset_name: `Car_${label.replace(/ /g, "_")}`,
          label,
        }
      : null,
    location,
    slot,
    installed_parts: installed,
    spare_parts: spare,
    sale_price: price,
    item_records: 1 + installed + spare,
  };
}

export const SAMPLE_CARS: Car[] = [
  car(
    "1000001",
    "NISSAN Skyline GT-R KPGC10 (1971)",
    "Nissan GTRSkylineKPGC10 1971",
    "active",
    0,
    24,
    3,
    38_500,
  ),
  // A name that did not resolve: the screens fall back to the blueprint label.
  car("1000002", null, "Honda CivicTypeR 2000", "garage", 1, 17, 0, 14_000),
  car("1000003", "SAMPLE Muscle GT (2015)", "Sample MuscleGT 2015", "garage", 2, 12, 1, 31_200),
  car("1000011", "SAMPLE Coupe (1989)", "Sample Coupe 1989", "warehouse", null, 9, 0, 62_000),
  car(
    "1000012",
    "SAMPLE Roadster (1994)",
    "Sample Roadster 1994",
    "warehouse",
    null,
    18,
    2,
    11_500,
  ),
  // Only a medium picture decoded: the panel shows it enlarged.
  car("1000013", "SAMPLE Hatch (2006)", "Sample Hatch 2006", "warehouse", null, 4, 0, 3_200, [
    "medium",
  ]),
  // A definition the vehicle content does not list: no name, no blueprint, no picture.
  car("1000014", null, null, "warehouse", null, 0, 0, 0, []),
];

export const SAMPLE_PROFILE: Profile = {
  version: 1,
  account_id: ACCOUNT,
  active: true,
  identity: { display_name: "Driver", persona_id: "1000000000000000001", account_id: ACCOUNT },
  bank: { balance: 250_000, formatted: "$250,000" },
  reputation: {
    score: { value: 412_350, stored: true },
    stored_level: { value: 18, stored: true },
    categories: {
      speed: { value: 132_400, stored: true },
      style: { value: 96_250, stored: true },
      build: { value: 71_800, stored: true },
      crew: { value: 58_900, stored: true },
      outlaw: { value: 53_000, stored: true },
    },
    level: 18,
    current_threshold: 380_000,
    next_threshold: 450_000,
    maximum_level: 50,
  },
  tables: {
    RepValuesTable: {
      RepScore: { value: 412_350, stored: true },
      RepLevel: { value: 18, stored: true },
      BuildScore: { value: 71_800, stored: true },
      CrewScore: { value: 58_900, stored: true },
      OutlawScore: { value: 53_000, stored: true },
      SpeedScore: { value: 132_400, stored: true },
      StyleScore: { value: 96_250, stored: true },
    },
    PrestigeMedalTable: {
      BuildMedal: { value: 0, stored: true },
      CrewMedal: { value: 0, stored: true },
      OutlawMedal: { value: 0, stored: true },
      SpeedMedal: { value: 1, stored: true },
      StyleMedal: { value: 0, stored: true },
      FinalEventMedal: { value: 0, stored: false },
    },
    GameplayStatsTable: {
      DistanceDriven: { value: 1_284_021, stored: true },
      CashEarned: { value: 1_840_500, stored: true },
      NumberOfEventsCompleted: { value: 64, stored: true },
      LargestFineEscaped: { value: 0, stored: false },
      LargestFineBusted: { value: 0, stored: false },
      TotalTimePlayed: { value: 151_200, stored: true },
      FavoriteVehicleId: { value: 1_000_001, stored: true },
      TopSpeed: { value: 312, stored: true },
      DistanceDrifted: { value: 86_400, stored: true },
    },
    SpeedListStatsTable: {
      Started: { value: 23, stored: true },
      Finished: { value: 21, stored: true },
      P1: { value: 9, stored: true },
      P2: { value: 5, stored: true },
      P3: { value: 3, stored: true },
      P4: { value: 2, stored: true },
      P5: { value: 1, stored: true },
      P6: { value: 1, stored: true },
      P7: { value: 0, stored: true },
      P8: { value: 0, stored: true },
    },
    ProgressionStats: { IntroCompleted: { value: 1, stored: true } },
  },
  garage: {
    slots: [0, 1, 2, 3, 4].map((index) => {
      const owned = SAMPLE_CARS.find((c) => c.slot === index && c.location !== "warehouse");
      return {
        index,
        primary: index === 0,
        item: owned
          ? {
              id: owned.id,
              definition: owned.definition,
              class: "RaceVehicle",
              name: owned.name,
              names: owned.names,
              vehicle: owned.vehicle,
              image: owned.image,
            }
          : null,
      };
    }),
    primary_vehicle: {
      id: SAMPLE_CARS[0]!.id,
      definition: SAMPLE_CARS[0]!.definition,
      class: "RaceVehicle",
      name: SAMPLE_CARS[0]!.name,
      names: SAMPLE_CARS[0]!.names,
      vehicle: SAMPLE_CARS[0]!.vehicle,
      image: SAMPLE_CARS[0]!.image,
    },
  },
  cars: SAMPLE_CARS,
  car_summary: {
    garage_used: 3,
    garage_slots: 5,
    warehouse_used: 4,
    warehouse_limit: 100,
    total_sale_value: SAMPLE_CARS.reduce((sum, c) => sum + c.sale_price, 0),
  },
  counts: {
    items: 533,
    items_by_class: { RaceVehicle: 7, Wrap: 3 },
    unresolved_items: 0,
    livery_records: 3,
    livery_bytes: 421_888,
    collectibles: 37,
    activities: 12,
    points_of_interest: 61,
  },
  save: {
    path: SAVE_PATH,
    schema_version: 5,
    generation: 1284,
    updated_at_ms: 1_792_438_812_000,
    updated_at_utc: "2026-10-19T19:40:12Z",
    file_bytes: 2_516_582,
    domains: {
      identity: { revision: 1, bytes: 412 },
      entitlements: { revision: 3, bytes: 18_204 },
      kickback: { revision: 2, bytes: 96 },
      settings: { revision: 5, bytes: 2_048 },
    },
  },
  content: {
    directory: "C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data\\artifacts\\content\\sample",
    chosen_by: "current-session",
  },
  car_images: SAMPLE_CAR_IMAGES,
  localization: {
    locale: "en_US",
    locale_from: "registry",
    game_directory: "C:\\Games\\Need for Speed",
    game_directory_from: "current-session",
    cars: 150,
  },
  warnings: [],
};

export const SAMPLE_PROFILE_LIST: ProfileList = {
  version: 1,
  accounts: [
    {
      account_id: ACCOUNT,
      active: true,
      display_name: "Driver",
      level: 18,
      stored_level: 18,
      score: 412_350,
      bank: { balance: 250_000, formatted: "$250,000" },
      updated_at_ms: 1_792_438_812_000,
      updated_at_utc: "2026-10-19T19:40:12Z",
      error: null,
    },
    {
      account_id: "1e2d3c4b5a69788796a5b4c3d2e1f00f",
      active: false,
      display_name: "Tester 2",
      level: 3,
      stored_level: 3,
      score: 12_400,
      bank: { balance: 12_500, formatted: "$12,500" },
      updated_at_ms: 1_792_100_000_000,
      updated_at_utc: "2026-10-15T21:46:40Z",
      error: null,
    },
    {
      account_id: "2d3c4b5a69788796a5b4c3d2e1f00f1e",
      active: false,
      display_name: null,
      level: null,
      stored_level: null,
      score: null,
      bank: null,
      updated_at_ms: null,
      updated_at_utc: null,
      error: "The save's schema is newer than this server reads.",
    },
  ],
  truncated: false,
  content: SAMPLE_PROFILE.content,
  warnings: [],
};

const DATA = "C:\\Afterhours\\AfterhoursData\\games\\nfs16\\data";
const SESSION_A = "5ed19fb4c0a14d2e9b7f3a6c8d1e2f30";
const SESSION_B = "7a2b9c1d0e3f4a5b6c7d8e9f0a1b2c3d";

const SERVER_LOG = [
  "2026-10-18T08:18:59.657Z  INFO nfs_server::startup: road network read from the installation segments=8652",
  "2026-10-18T08:19:01.002Z  INFO nfs_server: listening address=127.0.0.1",
  "2026-10-18T08:19:03.361Z  INFO nfs_server::lsx: handshake accepted connection=1",
  '2026-10-18T08:19:40.999Z  WARN nfs_server::diagnostics: unsupported operation received service="lsx" connection=1 correlation=Some(16) route=Some("GetBlockList") route_overflow=false seen=1 suppressed=0',
  '2026-10-18T08:19:41.015Z  WARN nfs_server::diagnostics: unsupported operation received service="lsx" connection=1 correlation=Some(17) route=Some("QueryFriends") route_overflow=false seen=1 suppressed=0',
  '2026-10-18T08:19:41.875Z  WARN nfs_server::diagnostics: unsupported operation received service="lsx" connection=1 correlation=Some(18) route=Some("QueryImage") route_overflow=false seen=1 suppressed=0',
  "2026-10-18T08:19:49.316Z  INFO nfs_server::world: owned replication queued objects=12",
  "2026-10-18T08:19:49.402Z  INFO nfs_server::world: owned replication queued objects=9",
  "2026-10-18T08:19:49.511Z  INFO nfs_server::world: owned replication queued objects=14",
  "2026-10-18T08:20:12.402Z  INFO nfs_server::scoring: scoring flag rule=7 on=true",
  "2026-10-18T08:20:12.950Z  INFO nfs_server::scoring: scoring flag rule=7 on=false",
  '2026-10-18T08:21:37.880Z  INFO nfs_server::items: owned items reply committed request="purchase" items=1',
  "2026-10-18T08:22:05.114Z ERROR nfs_server::players: customization timer missed deadline=Some(250) late_ms=12",
  "2026-10-18T08:25:30.000Z  INFO nfs_server: stopped",
].join("\n");

export const SAMPLE_SESSIONS: SessionList = {
  version: 1,
  data_directory: DATA,
  current: SESSION_A,
  sessions: [
    {
      id: SESSION_A,
      build: "v0.6.4",
      launcher_version: "0.6.4",
      profile_name: "Nova",
      current: true,
      directory: `${DATA}\\artifacts\\launcher\\v0.6.4\\20261018T081841Z-${SESSION_A}`,
      action: "start",
      started_utc: "2026-10-18T08:18:41Z",
      updated_utc: "2026-10-18T08:25:31Z",
      ended_utc: "2026-10-18T08:25:31Z",
      state: "finished",
      message: "Game and server stopped; account data is preserved.",
      files: [
        { name: "game.stderr.log", bytes: 0, lines: 0, truncated: false },
        { name: "game.stdout.log", bytes: 68, lines: 2, truncated: false },
        { name: "prepare.stdout.json", bytes: 2_458, lines: 1, truncated: false },
        { name: "request.json", bytes: 312, lines: 1, truncated: false },
        { name: "server.stderr.log", bytes: SERVER_LOG.length + 1, lines: 14, truncated: false },
        { name: "server.stdout.jsonl", bytes: 1_536, lines: 3, truncated: false },
        { name: "status.json", bytes: 219, lines: 1, truncated: false },
      ],
      files_truncated: false,
      server_log: {
        lines: 14,
        partial_last_line: false,
        levels: { error: 1, warn: 3, info: 10, debug: 0, trace: 0, other: 0 },
        unsupported_total: 3,
        unsupported: [
          { service: "lsx", route: "GetBlockList", warnings: 1 },
          { service: "lsx", route: "QueryFriends", warnings: 1 },
          { service: "lsx", route: "QueryImage", warnings: 1 },
        ],
        unsupported_truncated: false,
      },
      runs_directory: `${DATA}\\artifacts\\runs\\${SESSION_A}`,
      runs_directory_exists: false,
      crash_dumps: [],
      warnings: [],
    },
    {
      id: SESSION_B,
      current: false,
      directory: `${DATA}\\artifacts\\launcher\\${SESSION_B}`,
      action: "serve",
      started_utc: "2026-10-17T20:02:10Z",
      updated_utc: "2026-10-17T20:03:02Z",
      ended_utc: "2026-10-17T20:03:02Z",
      state: "failed",
      message: "The server exited before it was ready.",
      files: [
        { name: "prepare.stdout.json", bytes: 2_301, lines: 1, truncated: false },
        { name: "request.json", bytes: 298, lines: 1, truncated: false },
        { name: "server.stderr.log", bytes: 0, lines: 0, truncated: false },
        { name: "status.json", bytes: 231, lines: 1, truncated: false },
      ],
      files_truncated: false,
      server_log: {
        lines: 0,
        partial_last_line: false,
        levels: { error: 0, warn: 0, info: 0, debug: 0, trace: 0, other: 0 },
        unsupported_total: 0,
        unsupported: [],
        unsupported_truncated: false,
      },
      runs_directory: `${DATA}\\artifacts\\runs\\${SESSION_B}`,
      runs_directory_exists: false,
      crash_dumps: [],
      warnings: [],
    },
  ],
  truncated: false,
  crash_dump_directory: {
    path: "C:\\Users\\Driver\\Documents\\Need For Speed\\Temp",
    exists: true,
  },
  ea_desktop_logs: {
    path: "C:\\Users\\Driver\\AppData\\Local\\Electronic Arts\\EA Desktop\\Logs",
    exists: true,
  },
  warnings: [],
};

/** File contents for the preview's log viewer, by session ID and name. */
export function sampleFile(id: string, name: string): SessionFileText | null {
  if (id !== SESSION_A) return null;
  const texts: Record<string, string> = {
    "server.stderr.log": `${SERVER_LOG}\n`,
    "game.stdout.log": "Qt: Untested Windows version 10.0 detected!\n",
    "status.json": JSON.stringify({
      version: 1,
      id: SESSION_A,
      utc: "2026-10-18T08:25:31Z",
      state: "finished",
      message: "Game and server stopped; account data is preserved.",
      worker_pid: 4242,
      game_pid: null,
      server_pid: null,
    }),
  };
  const text = texts[name];
  if (text === undefined) return null;
  return { name, bytes: text.length, text, truncated: false };
}

/** A passing `check --json`, for the first run in the preview. */
export const SAMPLE_PREFLIGHT: Preflight = {
  version: 1,
  game_directory: "C:\Games\Need for Speed",
  data_directory: DATA,
  server_path: "C:\Users\Driver\AppData\Local\Programs\Afterhours\Afterhours.exe",
  server_sha256: "0".repeat(64),
  game_sha256: "1".repeat(64),
  activation_sha256: null,
  registered_client_path: null,
  compatibility_name: "Sample",
  requires_administrator: false,
  machine_changes: [],
  directory_write_access: "writable",
};

/** A square picture in one colour with a letter, as a mod's icon. */
function sampleIcon(hue: number, letter: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue} 70% 55%)"/><stop offset="1" stop-color="hsl(${hue + 40} 60% 22%)"/></linearGradient></defs><rect width="64" height="64" fill="url(#g)"/><text x="32" y="42" font-family="sans-serif" font-size="28" font-weight="700" fill="white" text-anchor="middle">${letter}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** A wide picture, as a mod's screenshot. */
export function sampleScreenshot(hue: number, n: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 50% 18%)"/><stop offset="1" stop-color="hsl(${hue + 60} 60% 40%)"/></linearGradient></defs><rect width="320" height="180" fill="url(#s)"/><rect x="0" y="120" width="320" height="60" fill="rgba(0,0,0,0.45)"/><text x="16" y="160" font-family="sans-serif" font-size="18" fill="white">Screenshot ${n}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function sampleMod(file: string, hue: number, fields: Partial<ModFile>): ModFile {
  return {
    file,
    kind: "mod",
    title: null,
    author: null,
    version: null,
    category: "Misc",
    description: null,
    link: null,
    icon: sampleIcon(hue, (fields.title ?? file).charAt(0)),
    screenshots: 0,
    size_bytes: 0,
    format: 5,
    game_version: 1449064563,
    profile: "NFS16",
    contains: [],
    ...fields,
  };
}

const SAMPLE_MOD_DATA = "C:\\Games\\Need for Speed\\ModData";

/** Two built packs, one Frosty has changed since, one never built, and the mod files. */
export const SAMPLE_MODS: ModsReport = {
  mod_data: SAMPLE_MOD_DATA,
  packs: [
    {
      name: "Night Drive",
      state: "ready",
      path: `${SAMPLE_MOD_DATA}\\Night Drive`,
      built_utc: "2026-12-09T21:14:00Z",
      size_bytes: 1_843_000_000,
      changed_since_built: false,
      list: "recorded",
      mods: [
        {
          file: "neon_nights.fbmod",
          name: "Neon Nights Lighting",
          version: "2.1",
          category: "Visuals",
          link: null,
          built: true,
          enabled: true,
        },
        {
          file: "wet_roads.fbmod",
          name: "Wet Road Reflections",
          version: "1.0",
          category: "Visuals",
          link: null,
          built: true,
          enabled: true,
        },
        {
          file: "clean_hud.fbmod",
          name: "Clean HUD",
          version: "0.9",
          category: "Interface",
          link: null,
          built: true,
          enabled: true,
        },
      ],
    },
    {
      name: "Testing",
      state: "ready",
      path: `${SAMPLE_MOD_DATA}\\Testing`,
      built_utc: "2026-12-02T18:40:00Z",
      size_bytes: 412_000_000,
      changed_since_built: true,
      list: "recorded",
      mods: [
        {
          file: "neon_nights.fbmod",
          name: "Neon Nights Lighting",
          version: "2.0",
          category: "Visuals",
          link: null,
          built: true,
          enabled: true,
        },
        {
          file: "garage_lights.fbmod",
          name: "Warm Garage Lights",
          version: "1.3",
          category: "Visuals",
          link: null,
          built: true,
          enabled: false,
        },
        {
          file: "sign_pack.fbmod",
          name: null,
          version: null,
          category: null,
          link: null,
          built: false,
          enabled: true,
        },
      ],
    },
    {
      name: "Editor",
      state: "other-install",
      path: `${SAMPLE_MOD_DATA}\\Editor`,
      built_utc: null,
      size_bytes: 0,
      changed_since_built: null,
      list: "missing",
      mods: [],
    },
  ],
  manager: {
    config: "C:\\Users\\Driver\\AppData\\Local\\Frosty\\manager_config.json",
    game_path: "C:\\Games\\Need for Speed\\",
    same_game: true,
    custom_mods_dir: null,
  },
  library: {
    dir: "C:\\Tools\\FrostyModManager\\Mods\\NFS16",
    mods: [
      sampleMod("clean_hud.fbmod", 190, {
        title: "Clean HUD",
        author: "Sample Author",
        version: "0.9",
        category: "Interface",
        description: "Hides the speedometer background and the minimap frame.",
        size_bytes: 3_400_000,
      }),
      sampleMod("neon_nights.fbmod", 300, {
        title: "Neon Nights Lighting",
        author: "Sample Author",
        version: "2.1",
        category: "Visuals",
        description:
          "Stronger neon and street lights at night across Ventura Bay.\n\nNo gameplay changes; works with any car.",
        link: "https://example.org/mods/neon-nights",
        screenshots: 3,
        size_bytes: 1_210_000_000,
      }),
      sampleMod("old_tune.fbmod", 30, {
        kind: "legacy",
        format: null,
        game_version: null,
        profile: null,
        category: null,
        icon: null,
        size_bytes: 88_000,
      }),
      sampleMod("payback_wheels.fbmod", 10, {
        kind: "other-game",
        title: "Payback Wheels",
        author: "Someone Else",
        version: "1.0",
        profile: "NFSPayback",
        size_bytes: 12_000_000,
      }),
      sampleMod("sign_pack.fbmod", 120, {
        title: "Ventura Bay Signs",
        author: "Sample Author",
        version: "1.1",
        category: "Visuals",
        screenshots: 1,
        size_bytes: 54_000_000,
      }),
      sampleMod("garage_lights.fbmod", 45, {
        title: "Warm Garage Lights",
        version: "1.3",
        category: "Visuals",
        size_bytes: 21_000_000,
      }),
      sampleMod("wet_roads.fbmod", 210, {
        title: "Wet Road Reflections",
        author: "Sample Author",
        version: "1.0",
        category: "Visuals",
        description: "Sharper reflections on wet roads.",
        screenshots: 2,
        size_bytes: 560_000_000,
      }),
    ],
  },
};
