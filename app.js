const gamesBody = document.querySelector("#games");
const statusMessage = document.querySelector("#status");
const tableWrap = document.querySelector("#table-wrap");
const gameCount = document.querySelector("#game-count");
const searchInput = document.querySelector("#search");
const sortSelect = document.querySelector("#sort");
const hideZeroAchievementsToggle = document.querySelector("#hide-zero-achievements");
const completedToggle = document.querySelector("#completed");

let allGames = [];

function formatPlaytime(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${remainingMinutes} min`;
  return remainingMinutes === 0 ? `${hours} h` : `${hours} h ${remainingMinutes} min`;
}

function formatLastPlayed(timestamp) {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "Jamais joué";
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium" })
    .format(new Date(timestamp * 1000));
}

function makeCell(text) {
  const cell = document.createElement("td");
  cell.textContent = text;
  return cell;
}

function render() {
  const query = searchInput.value.trim().toLocaleLowerCase("fr");
  const visibleGames = allGames
    .filter((game) => !hideZeroAchievementsToggle.checked || game.achievementsUnlocked !== 0)
    .filter((game) => !completedToggle.checked || game.isCompleted === true)
    .filter((game) => game.name.toLocaleLowerCase("fr").includes(query))
    .sort((a, b) => {
      switch (sortSelect.value) {
        case "last-played":
          return (b.lastPlayedTimestamp ?? 0) - (a.lastPlayedTimestamp ?? 0);
        case "achievements":
          return (b.achievementRatio ?? -1) - (a.achievementRatio ?? -1);
        case "name":
          return a.name.localeCompare(b.name, "fr");
        default:
          return b.playtimeMinutes - a.playtimeMinutes;
      }
    });

  gamesBody.replaceChildren();
  gameCount.textContent = `${visibleGames.length} jeu${visibleGames.length === 1 ? "" : "x"}`;
  if (visibleGames.length === 0) {
    tableWrap.hidden = true;
    statusMessage.hidden = false;
    statusMessage.textContent = allGames.length ? "Aucun jeu ne correspond à ces filtres." : "Aucun jeu dans cette bibliothèque.";
    return;
  }

  const rows = document.createDocumentFragment();
  for (const game of visibleGames) {
    const row = document.createElement("tr");
    const nameCell = document.createElement("td");
    const nameWrap = document.createElement("div");
    const icon = document.createElement(game.iconUrl ? "img" : "span");
    icon.className = "game-icon";
    icon.setAttribute("aria-hidden", "true");
    if (game.iconUrl) {
      icon.src = game.iconUrl;
      icon.alt = "";
      icon.loading = "lazy";
      icon.decoding = "async";
      icon.addEventListener("error", () => {
        const fallback = document.createElement("span");
        fallback.className = "game-icon";
        fallback.setAttribute("aria-hidden", "true");
        fallback.textContent = game.name.slice(0, 2).toLocaleUpperCase("fr");
        icon.replaceWith(fallback);
      }, { once: true });
    } else {
      icon.textContent = game.name.slice(0, 2).toLocaleUpperCase("fr");
    }
    const name = document.createElement("span");
    name.className = "game-name-text";
    name.textContent = game.name;
    nameWrap.className = "game-name";
    nameWrap.append(icon, name);
    nameCell.append(nameWrap);

    row.append(nameCell, makeCell(formatPlaytime(game.playtimeMinutes)), makeCell(formatLastPlayed(game.lastPlayedTimestamp)));

    const achievementsCell = document.createElement("td");
    if (Number.isFinite(game.achievementsUnlocked) && Number.isFinite(game.achievementsTotal)) {
      const percentage = game.achievementsTotal > 0
        ? Math.round((game.achievementsUnlocked / game.achievementsTotal) * 100)
        : null;
      const label = game.achievementsTotal === 0
        ? "Aucun succès"
        : `${game.achievementsUnlocked} / ${game.achievementsTotal}`;
      const achievement = document.createElement("span");
      achievement.className = `achievement${game.isCompleted ? " complete" : ""}`;
      achievement.textContent = label;
      if (percentage !== null) {
        achievement.title = `${percentage} %`;
        const bar = document.createElement("span");
        bar.className = "achievement-bar";
        const fill = document.createElement("span");
        fill.style.width = `${Math.max(0, Math.min(100, percentage))}%`;
        bar.append(fill);
        achievement.append(bar);
      }
      achievementsCell.append(achievement);
    } else {
      achievementsCell.textContent = "N/A";
    }
    row.append(achievementsCell);
    rows.append(row);
  }

  gamesBody.append(rows);
  statusMessage.hidden = true;
  tableWrap.hidden = false;
}

async function loadGames() {
  try {
    const response = await fetch("data/games.json", { cache: "no-cache" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Format de données invalide");

    allGames = data.map((game) => ({
      ...game,
      playtimeMinutes: Number.isFinite(game.playtimeMinutes) ? game.playtimeMinutes : 0,
      achievementRatio:
        Number.isFinite(game.achievementsUnlocked) &&
        Number.isFinite(game.achievementsTotal) &&
        game.achievementsTotal > 0
          ? game.achievementsUnlocked / game.achievementsTotal
          : null,
    }));
    render();
  } catch (error) {
    statusMessage.textContent = `Impossible de charger la bibliothèque (${error.message}).`;
    statusMessage.classList.add("error");
  }
}

searchInput.addEventListener("input", render);
sortSelect.addEventListener("change", render);
hideZeroAchievementsToggle.addEventListener("change", render);
completedToggle.addEventListener("change", render);
loadGames();
