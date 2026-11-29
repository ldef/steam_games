import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outputPath = resolve(root, "data", "games.json");
const requestDelayMs = 250;
let lastRequestAt = 0;

async function loadEnvFile() {
  try {
    const contents = await readFile(resolve(root, ".env"), "utf8");
    for (const line of contents.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
      if (!match || process.env[match[1]] !== undefined) continue;

      let value = match[2];
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      } else {
        value = value.replace(/\s+#.*$/, "").trim();
      }
      process.env[match[1]] = value;
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing ${name}. Set it in the environment or in .env.`);
  }
  return value;
}

function sleep(ms) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

async function getJson(url) {
  const elapsed = Date.now() - lastRequestAt;
  if (lastRequestAt && elapsed < requestDelayMs) {
    await sleep(requestDelayMs - elapsed);
  }
  lastRequestAt = Date.now();

  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) {
    throw new Error(`Steam API returned HTTP ${response.status}`);
  }
  return response.json();
}

function apiUrl(endpoint, params) {
  const url = new URL(`https://api.steampowered.com/${endpoint}`);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url;
}

async function getAchievements(appid, steamId, apiKey, cachedGame, activityChanged) {
  let total = null;
  let unlocked = null;

  try {
    const schema = await getJson(
      apiUrl("ISteamUserStats/GetSchemaForGame/v2/", {
        key: apiKey,
        appid: String(appid),
      }),
    );
    const schemaAchievements = schema?.game?.availableGameStats?.achievements;
    total = Array.isArray(schemaAchievements) ? schemaAchievements.length : 0;
  } catch (error) {
    console.warn(`App ${appid}: achievement schema unavailable (${error.message})`);
  }

  if (total === 0) {
    return {
      achievementsUnlocked: 0,
      achievementsTotal: 0,
      playerStatsQueried: false,
    };
  }

  const cachedStatsAvailable =
    Number.isFinite(cachedGame?.achievementsUnlocked) &&
    Number.isFinite(cachedGame?.achievementsTotal);
  const totalChanged =
    total !== null &&
    cachedStatsAvailable &&
    total !== cachedGame.achievementsTotal;
  const refreshPlayerStats =
    !cachedStatsAvailable || activityChanged || totalChanged;

  if (!refreshPlayerStats) {
    return {
      achievementsUnlocked: cachedGame.achievementsUnlocked,
      achievementsTotal: total ?? cachedGame.achievementsTotal,
      playerStatsQueried: false,
    };
  }

  try {
    const stats = await getJson(
      apiUrl("ISteamUserStats/GetPlayerAchievements/v1/", {
        key: apiKey,
        steamid: steamId,
        appid: String(appid),
      }),
    );
    const achievements = stats?.playerstats?.achievements;
    if (stats?.playerstats?.success !== false && Array.isArray(achievements)) {
      if (total === null) total = achievements.length;
      unlocked = achievements.reduce(
        (count, achievement) => count + (achievement.achieved === 1 ? 1 : 0),
        0,
      );
    } else {
      const message = stats?.playerstats?.error ?? "player statistics are unavailable";
      console.warn(`App ${appid}: ${message}`);
    }
  } catch (error) {
    console.warn(`App ${appid}: player achievements unavailable (${error.message})`);
  }

  if (unlocked === null && cachedStatsAvailable && !totalChanged) {
    unlocked = cachedGame.achievementsUnlocked;
    if (total === null) total = cachedGame.achievementsTotal;
  }

  return {
    achievementsUnlocked: unlocked,
    achievementsTotal: total,
    playerStatsQueried: true,
  };
}

async function main() {
  await loadEnvFile();
  const apiKey = requiredEnv("STEAM_API_KEY");
  const steamId = requiredEnv("STEAM_ID");
  const owned = await getJson(
    apiUrl("IPlayerService/GetOwnedGames/v1/", {
      key: apiKey,
      steamid: steamId,
      include_appinfo: "1",
      include_played_free_games: "1",
    }),
  );
  const games = owned?.response?.games;
  if (!Array.isArray(games)) {
    throw new Error("Steam API response did not contain an owned games list.");
  }

  const previousGames = new Map();
  try {
    const cachedGames = JSON.parse(await readFile(outputPath, "utf8"));
    if (Array.isArray(cachedGames)) {
      for (const game of cachedGames) {
        if (Number.isInteger(game.appid)) previousGames.set(game.appid, game);
      }
    } else {
      console.warn("Existing games.json is not an array; achievement cache will be ignored.");
    }
  } catch (error) {
    if (error.code !== "ENOENT") {
      console.warn(`Could not read existing games.json cache (${error.message}).`);
    }
  }

  console.log(`Checking achievement schemas for ${games.length} games...`);
  const result = [];
  let playerStatsQueryCount = 0;
  for (const game of games) {
    const appid = Number(game.appid);
    const playtimeMinutes = Number.isFinite(Number(game.playtime_forever))
      ? Number(game.playtime_forever)
      : 0;
    const lastPlayedTimestamp =
      Number.isFinite(Number(game.rtime_last_played)) && Number(game.rtime_last_played) > 0
        ? Number(game.rtime_last_played)
        : null;
    const cachedGame = previousGames.get(appid);
    const activityChanged =
      !cachedGame ||
      cachedGame.playtimeMinutes !== playtimeMinutes ||
      cachedGame.lastPlayedTimestamp !== lastPlayedTimestamp;
    const {
      achievementsUnlocked,
      achievementsTotal,
      playerStatsQueried,
    } = await getAchievements(
      appid,
      steamId,
      apiKey,
      cachedGame,
      activityChanged,
    );
    if (playerStatsQueried) playerStatsQueryCount += 1;

    result.push({
      appid,
      name: typeof game.name === "string" && game.name.trim() ? game.name : `App ${appid}`,
      iconUrl:
        typeof game.img_icon_url === "string" && /^[\da-f]{1,64}$/i.test(game.img_icon_url)
          ? `https://cdn.cloudflare.steamstatic.com/steamcommunity/public/images/apps/${appid}/${game.img_icon_url}.jpg`
          : null,
      playtimeMinutes,
      lastPlayedTimestamp,
      achievementsUnlocked,
      achievementsTotal,
      isCompleted:
        achievementsTotal !== null &&
        achievementsTotal > 0 &&
        achievementsUnlocked === achievementsTotal,
    });
  }

  await mkdir(dirname(outputPath), { recursive: true });
  const temporaryPath = `${outputPath}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(result, null, 2)}\n`, "utf8");
  await rename(temporaryPath, outputPath);
  console.log(
    `Wrote ${result.length} games to ${outputPath}; queried player achievements for ${playerStatsQueryCount} games.`,
  );
}

main().catch((error) => {
  console.error(`Steam library update failed: ${error.message}`);
  process.exitCode = 1;
});
