const gamesBody = document.querySelector("#games");
const statusMessage = document.querySelector("#status");
const tableWrap = document.querySelector("#table-wrap");
const gameCount = document.querySelector("#game-count");
const statGameCount = document.querySelector("#stat-game-count");
const statPlaytime = document.querySelector("#stat-playtime");
const statCompleted = document.querySelector("#stat-completed");
const statLastPlayed = document.querySelector("#stat-last-played");
const searchInput = document.querySelector("#search");
const mobileSortSelect = document.querySelector("#mobile-sort");
const hideZeroAchievementsToggle = document.querySelector("#hide-zero-achievements");
const completedToggle = document.querySelector("#completed");

let allGames = [];
let sortKey = "playtime";
let sortDirection = "descending";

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

function updateDashboard() {
  const totalPlaytime = allGames.reduce((total, game) => total + game.playtimeMinutes, 0);
  const completedGames = allGames.filter((game) => game.isCompleted === true).length;
  const lastPlayedTimestamp = allGames.reduce(
    (latest, game) => Number.isFinite(game.lastPlayedTimestamp)
      ? Math.max(latest, game.lastPlayedTimestamp)
      : latest,
    0,
  );

  statGameCount.textContent = String(allGames.length);
  statPlaytime.textContent = formatPlaytime(totalPlaytime);
  statCompleted.textContent = String(completedGames);
  statLastPlayed.textContent = lastPlayedTimestamp > 0
    ? formatLastPlayed(lastPlayedTimestamp)
    : "Aucune activité";
}

function makeCell(text, label) {
  const cell = document.createElement("td");
  cell.textContent = text;
  cell.dataset.label = label;
  return cell;
}

function compareGames(a, b) {
  let comparison = 0;
  if (sortKey === "name") {
    comparison = a.name.localeCompare(b.name, "fr");
  } else {
    const values = {
      playtime: [a.playtimeMinutes, b.playtimeMinutes],
      "last-played": [a.lastPlayedTimestamp, b.lastPlayedTimestamp],
      achievements: [a.achievementRatio, b.achievementRatio],
    }[sortKey];
    const [valueA, valueB] = values;
    if (valueA === null || valueB === null) {
      return valueA === valueB ? 0 : valueA === null ? 1 : -1;
    }
    comparison = valueA - valueB;
  }
  return sortDirection === "ascending" ? comparison : -comparison;
}

function updateSortIndicators() {
  for (const header of document.querySelectorAll("[data-sort-header]")) {
    const active = header.dataset.sortHeader === sortKey;
    header.setAttribute("aria-sort", active ? sortDirection : "none");
    const indicator = header.querySelector(".sort-indicator");
    indicator.textContent = active ? (sortDirection === "ascending" ? "↑" : "↓") : "";
  }
}

function handleSortClick(event) {
  const button = event.target.closest("[data-sort]");
  if (!button) return;

  if (button.dataset.sort === sortKey) {
    sortDirection = sortDirection === "ascending" ? "descending" : "ascending";
  } else {
    sortKey = button.dataset.sort;
    sortDirection = sortKey === "name" ? "ascending" : "descending";
  }
  render();
}

function handleMobileSortChange() {
  sortKey = mobileSortSelect.value;
  sortDirection = sortKey === "name" ? "ascending" : "descending";
  render();
}

function render() {
  const query = searchInput.value.trim().toLocaleLowerCase("fr");
  const visibleGames = allGames
    .filter((game) => !hideZeroAchievementsToggle.checked || game.achievementsUnlocked !== 0)
    .filter((game) => !completedToggle.checked || game.isCompleted === true)
    .filter((game) => game.name.toLocaleLowerCase("fr").includes(query))
    .sort(compareGames);

  updateSortIndicators();
  mobileSortSelect.value = sortKey;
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

    row.append(
      nameCell,
      makeCell(formatPlaytime(game.playtimeMinutes), "Temps de jeu"),
      makeCell(formatLastPlayed(game.lastPlayedTimestamp), "Dernier lancement"),
    );

    const achievementsCell = document.createElement("td");
    achievementsCell.dataset.label = "Succès";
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
    updateDashboard();
    render();
  } catch (error) {
    statusMessage.textContent = `Impossible de charger la bibliothèque (${error.message}).`;
    statusMessage.classList.add("error");
  }
}

searchInput.addEventListener("input", render);
document.querySelector("thead").addEventListener("click", handleSortClick);
mobileSortSelect.addEventListener("change", handleMobileSortChange);
hideZeroAchievementsToggle.addEventListener("change", render);
completedToggle.addEventListener("change", render);
loadGames();
