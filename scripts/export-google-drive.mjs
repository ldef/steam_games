import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataPath = resolve(root, "data", "games.json");
const tokenUrl = "https://oauth2.googleapis.com/token";
const driveFilesUrl = "https://www.googleapis.com/drive/v3/files";
const driveUploadFilesUrl = "https://www.googleapis.com/upload/drive/v3/files";
const folderMimeType = "application/vnd.google-apps.folder";

async function getDriveRootId(accessToken) {
  const url = new URL(`${driveFilesUrl}/root`);
  url.searchParams.set("fields", "id");
  const rootFolder = await driveRequest(url, accessToken, {}, "Read Drive root folder");
  if (typeof rootFolder.id !== "string") {
    throw new Error("Google Drive did not return the root folder ID.");
  }
  return rootFolder.id;
}

async function getAccessToken() {
  const response = await fetch(tokenUrl, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_OAUTH_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`Google OAuth token request failed with HTTP ${response.status}.`);
  }
  const result = await response.json();
  if (typeof result.access_token !== "string") {
    throw new Error("Google OAuth response did not contain an access token.");
  }
  return result.access_token;
}

async function driveRequest(url, accessToken, options = {}, operation = "Google Drive request") {
  const response = await fetch(url, {
    ...options,
    headers: {
      authorization: `Bearer ${accessToken}`,
      ...options.headers,
    },
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    const responseText = await response.text();
    let details = responseText;
    try {
      const errorResponse = JSON.parse(responseText);
      details = errorResponse.error?.message ?? responseText;
      const reason = errorResponse.error?.errors?.[0]?.reason;
      if (reason) details += ` (${reason})`;
    } catch {
      details = responseText;
    }
    throw new Error(`${operation} failed with HTTP ${response.status}: ${details}`);
  }
  return response.json();
}

async function listFiles(accessToken, query) {
  const files = [];
  let pageToken;

  do {
    const url = new URL(driveFilesUrl);
    const params = new URLSearchParams({
      q: query,
      spaces: "drive",
      pageSize: "100",
      orderBy: "modifiedTime desc",
      fields: "nextPageToken,files(id,name,mimeType)",
    });
    if (pageToken) params.set("pageToken", pageToken);
    url.search = params;

    const result = await driveRequest(url, accessToken, {}, "List Drive files");
    files.push(...(result.files ?? []));
    pageToken = result.nextPageToken;
  } while (pageToken);

  return files;
}

async function findOrCreateGamesFolder(accessToken, rootFolderId) {
  const folders = await listFiles(
    accessToken,
    `name = 'Games' and mimeType = '${folderMimeType}' and '${rootFolderId}' in parents and trashed = false`,
  );
  if (folders.length > 0) return folders[0];

  const folder = await driveRequest(
    new URL(driveFilesUrl),
    accessToken,
    {
      method: "POST",
      headers: { "content-type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        name: "Games",
        mimeType: folderMimeType,
        parents: [rootFolderId],
      }),
    },
    "Create Games folder",
  );
  if (typeof folder.id !== "string") {
    throw new Error("Google Drive did not return an ID for the Games folder.");
  }
  return folder;
}

async function findGamesJson(accessToken, folderId) {
  const files = await listFiles(
    accessToken,
    `name = 'games.json' and '${folderId}' in parents and trashed = false`,
  );
  return files.find((file) => file.mimeType !== folderMimeType) ?? null;
}

async function uploadGamesJson(accessToken, folderId, existingFile, contents) {
  const boundary = `steam_games_${Date.now()}`;
  const metadata = existingFile
    ? { name: "games.json", mimeType: "application/json" }
    : { name: "games.json", mimeType: "application/json", parents: [folderId] };
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    ),
    contents,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const endpoint = existingFile
    ? `${driveUploadFilesUrl}/${encodeURIComponent(existingFile.id)}`
    : driveUploadFilesUrl;
  const url = new URL(endpoint);
  url.search = new URLSearchParams({
    uploadType: "multipart",
    fields: "id,name,webViewLink",
  });

  return driveRequest(
    url,
    accessToken,
    {
      method: existingFile ? "PATCH" : "POST",
      headers: {
        "content-type": `multipart/related; boundary=${boundary}`,
        "content-length": String(body.length),
      },
      body,
    },
    existingFile ? "Update games.json in Drive" : "Upload games.json to Drive",
  );
}

async function main() {
  const { GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN } =
    process.env;
  if (!GOOGLE_OAUTH_CLIENT_ID || !GOOGLE_OAUTH_CLIENT_SECRET || !GOOGLE_OAUTH_REFRESH_TOKEN) {
    console.warn(
      "Google Drive export skipped: configure GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REFRESH_TOKEN.",
    );
    return;
  }

  const contents = await readFile(dataPath);
  const games = JSON.parse(contents);
  if (!Array.isArray(games)) {
    throw new Error("data/games.json must contain a JSON array.");
  }

  const accessToken = await getAccessToken();
  const rootFolderId = await getDriveRootId(accessToken);
  const folder = await findOrCreateGamesFolder(accessToken, rootFolderId);
  const existingFile = await findGamesJson(accessToken, folder.id);
  const uploadedFile = await uploadGamesJson(accessToken, folder.id, existingFile, contents);
  console.log(
    `Google Drive: ${existingFile ? "updated" : "created"} ${uploadedFile.name} in Games (${uploadedFile.id}).`,
  );
}

main().catch((error) => {
  console.error(`Google Drive export failed: ${error.message}`);
  process.exitCode = 1;
});
