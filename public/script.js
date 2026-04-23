const PAGE = document.body.dataset.page;
const COOKIE_KEY = "cubing_cookie_preference";
const LOCAL_SOLVES_KEY = "cubing_local_solves";

const appState = {
  transientSolves: [],
};

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function setStatus(el, message, type = "") {
  if (!el) return;
  el.textContent = message;
  el.className = type ? `status ${type}` : "status";
}

function formatTime(ms) {
  const minutes = Math.floor(ms / 60000);
  const seconds = Math.floor((ms % 60000) / 1000);
  const millis = Math.floor(ms % 1000);
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

function hasCookieConsent() {
  return localStorage.getItem(COOKIE_KEY) === "accepted";
}

function readLocalSolves() {
  if (hasCookieConsent()) {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_SOLVES_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return appState.transientSolves;
}

function writeLocalSolves(solves) {
  if (hasCookieConsent()) {
    localStorage.setItem(LOCAL_SOLVES_KEY, JSON.stringify(solves));
  } else {
    appState.transientSolves = solves;
  }
}

function pushSolve(solve) {
  if (!solve || typeof solve !== "object") return;
  const timeMs = Math.round(Number(solve.timeMs));
  if (!Number.isFinite(timeMs) || timeMs <= 0) return;
  const cubeType = String(solve.cubeType || "").trim() || "3x3";
  const createdAtRaw = String(solve.createdAt || "");
  const createdAt = Number.isNaN(new Date(createdAtRaw).getTime()) ? new Date().toISOString() : createdAtRaw;
  const id = solve.id ? String(solve.id) : "";
  const nextSolve = {
    id,
    timeMs,
    cubeType,
    createdAt,
    synced: Boolean(solve.synced),
  };
  const solves = readLocalSolves();
  const duplicate = solves.some(
    (entry) =>
      (id && entry.id && String(entry.id) === id) ||
      (Number(entry.timeMs) === timeMs && String(entry.cubeType) === cubeType && String(entry.createdAt) === createdAt),
  );
  if (duplicate) return;
  solves.unshift(nextSolve);
  writeLocalSolves(solves.slice(0, 250));
}

function averageOf(count, times) {
  if (times.length < count) return null;
  const sample = times.slice(0, count);
  if (sample.length < 3) {
    return Math.round(sample.reduce((sum, t) => sum + t, 0) / sample.length);
  }
  const sorted = [...sample].sort((a, b) => a - b);
  sorted.shift();
  sorted.pop();
  return Math.round(sorted.reduce((sum, t) => sum + t, 0) / sorted.length);
}

function storageAdapter() {
  return {
    getItem(key) {
      return sessionStorage.getItem(key);
    },
    setItem(key, value) {
      sessionStorage.setItem(key, value);
    },
    removeItem(key) {
      sessionStorage.removeItem(key);
    },
  };
}

function getSupabaseConfig() {
  const cfg = window.CUBING_CONFIG || {};
  return {
    url: cfg.supabaseUrl || "",
    anonKey: cfg.supabaseAnonKey || "",
    siteUrl: cfg.siteUrl || window.location.origin,
  };
}

function createSupabaseClient() {
  const { url, anonKey } = getSupabaseConfig();
  if (!url || !anonKey || !window.supabase) return null;
  return window.supabase.createClient(url, anonKey, {
    auth: {
      storage: storageAdapter(),
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

const supabase = createSupabaseClient();

async function getAccessToken() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token || null;
}

async function apiFetch(path, options = {}) {
  const token = await getAccessToken();
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(path, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }
  return payload;
}

function buildNavbar() {
  const target = document.querySelector(".navbar");
  if (!target) return;
  target.innerHTML = `
    <div class="container navbar-inner">
      <a class="brand" href="/">Cubing Arena</a>
      <nav class="nav-links" aria-label="Main navigation">
        <div class="nav-group">
          <button class="nav-trigger" aria-expanded="false">Home</button>
          <div class="nav-menu">
            <a href="/">Overview</a>
            <a href="/#algorithms">Algorithms</a>
          </div>
        </div>
        <div class="nav-group">
          <button class="nav-trigger" aria-expanded="false">Timer</button>
          <div class="nav-menu">
            <a href="/timer">Session Timer</a>
            <a href="/profile">My Stats</a>
          </div>
        </div>
        <div class="nav-group">
          <button class="nav-trigger" aria-expanded="false">Algorithms</button>
          <div class="nav-menu">
            <a href="/#algorithms">2-Look OLL</a>
            <a href="/#algorithms">2-Look PLL</a>
          </div>
        </div>
        <div class="nav-group">
          <button class="nav-trigger" aria-expanded="false">Leaderboard</button>
          <div class="nav-menu">
            <a href="/leaderboard">Global Rankings</a>
            <a href="/timer">Track New PB</a>
          </div>
        </div>
        <div class="nav-group">
          <button class="nav-trigger" aria-expanded="false">Profile</button>
          <div class="nav-menu">
            <a href="/profile">Account</a>
            <a href="/login">Login</a>
            <a href="/register">Register</a>
            <a href="/admin">Admin</a>
          </div>
        </div>
      </nav>
    </div>
  `;

  const groups = [...target.querySelectorAll(".nav-group")];
  groups.forEach((group) => {
    const trigger = group.querySelector(".nav-trigger");
    const menu = group.querySelector(".nav-menu");
    trigger?.addEventListener("click", () => {
      const isOpen = menu?.classList.contains("open");
      groups.forEach((g) => {
        g.querySelector(".nav-menu")?.classList.remove("open");
        g.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "false");
      });
      if (!isOpen) {
        menu?.classList.add("open");
        trigger?.setAttribute("aria-expanded", "true");
      }
    });
  });

  document.addEventListener("click", (event) => {
    if (!target.contains(event.target)) {
      groups.forEach((group) => {
        group.querySelector(".nav-menu")?.classList.remove("open");
        group.querySelector(".nav-trigger")?.setAttribute("aria-expanded", "false");
      });
    }
  });
}

function initCookieConsent() {
  const banner = $("cookieBanner");
  const accept = $("cookieAccept");
  const decline = $("cookieDecline");
  if (!banner || !accept || !decline) return;

  const preference = localStorage.getItem(COOKIE_KEY);
  if (!preference) {
    banner.classList.add("open");
  }

  accept.addEventListener("click", () => {
    localStorage.setItem(COOKIE_KEY, "accepted");
    banner.classList.remove("open");
  });

  decline.addEventListener("click", () => {
    localStorage.setItem(COOKIE_KEY, "declined");
    localStorage.removeItem(LOCAL_SOLVES_KEY);
    banner.classList.remove("open");
  });
}

async function requireAuth(redirectPath = "/login") {
  if (!supabase) {
    window.location.href = redirectPath;
    return null;
  }
  const { data } = await supabase.auth.getSession();
  if (!data.session) {
    window.location.href = redirectPath;
    return null;
  }
  return data.session;
}

async function initLoginPage() {
  const status = $("loginStatus");
  const form = $("loginForm");
  const loginButton = $("loginButton");
  const googleButton = $("googleLogin");
  const githubButton = $("githubLogin");

  if (!supabase) {
    setStatus(status, "Supabase config missing. Set values in public/config.js.", "error");
    return;
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginButton.disabled = true;
    setStatus(status, "Signing in...");
    try {
      const email = $("loginEmail").value.trim();
      const password = $("loginPassword").value;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      setStatus(status, "Login successful. Redirecting...", "success");
      setTimeout(() => {
        window.location.href = "/profile";
      }, 450);
    } catch (error) {
      setStatus(status, error.message || "Login failed", "error");
    } finally {
      loginButton.disabled = false;
    }
  });

  const startOAuth = async (provider) => {
    setStatus(status, `Redirecting to ${provider}...`);
    const { siteUrl } = getSupabaseConfig();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${siteUrl}/profile`,
      },
    });
    if (error) setStatus(status, error.message, "error");
  };

  googleButton?.addEventListener("click", () => startOAuth("google"));
  githubButton?.addEventListener("click", () => startOAuth("github"));
}

async function initRegisterPage() {
  const status = $("registerStatus");
  const form = $("registerForm");
  const button = $("registerButton");

  if (!supabase) {
    setStatus(status, "Supabase config missing. Set values in public/config.js.", "error");
    return;
  }

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = true;
    setStatus(status, "Creating account...");
    try {
      const email = $("registerEmail").value.trim();
      const password = $("registerPassword").value;
      const fullName = $("registerName").value.trim();
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
        },
      });
      if (error) throw error;
      setStatus(status, "Account created. Check your email for verification.", "success");
      form.reset();
    } catch (error) {
      setStatus(status, error.message || "Registration failed", "error");
    } finally {
      button.disabled = false;
    }
  });
}

async function initProfilePage() {
  const status = $("profileStatus");
  if (!(await requireAuth())) return;
  if (!supabase) return;

  setStatus(status, "Loading profile...");
  try {
    const userPayload = await apiFetch("/api/getUser");
    $("profileName").textContent = userPayload.user?.fullName || userPayload.user?.email || "-";
    $("profileEmail").textContent = userPayload.user?.email || "-";
    $("profileRole").textContent = userPayload.user?.role || "user";

    const solvesPayload = await apiFetch("/api/getSolves?scope=mine");
    const solves = solvesPayload.solves || [];
    ["2x2", "3x3", "4x4"].forEach((cube) => {
      const pb = solves
        .filter((s) => s.cube_type === cube)
        .reduce((best, s) => (s.time_ms < best ? s.time_ms : best), Number.POSITIVE_INFINITY);
      const target = $(`pb${cube}`);
      if (target) target.textContent = Number.isFinite(pb) ? formatTime(pb) : "-";
    });

    setStatus(status, "Profile loaded.", "success");
  } catch (error) {
    setStatus(status, error.message || "Could not load profile.", "error");
  }

  $("logoutButton")?.addEventListener("click", async () => {
    await supabase.auth.signOut();
    sessionStorage.clear();
    window.location.href = "/login";
  });
}

async function initLeaderboardPage() {
  const status = $("leaderboardStatus");
  const body = $("leaderboardBody");
  const filter = $("leaderboardCube");
  const refresh = $("refreshLeaderboard");

  const loadLeaderboard = async () => {
    setStatus(status, "Loading leaderboard...");
    refresh.disabled = true;
    try {
      const cubeType = filter.value;
      const qs = new URLSearchParams({ scope: "leaderboard" });
      if (cubeType !== "all") qs.set("cubeType", cubeType);
      const payload = await apiFetch(`/api/getSolves?${qs.toString()}`);
      const rows = payload.solves || [];
      body.innerHTML = rows
        .map(
          (row, idx) => `
            <tr>
              <td>${idx + 1}</td>
              <td>${escapeHtml(row.display_name || row.email || "Anonymous")}</td>
              <td>${escapeHtml(row.cube_type)}</td>
              <td>${formatTime(row.time_ms)}</td>
              <td>${formatDate(row.created_at)}</td>
            </tr>
          `,
        )
        .join("");
      if (!rows.length) body.innerHTML = '<tr><td colspan="5">No solves yet.</td></tr>';
      setStatus(status, "Leaderboard updated.", "success");
    } catch (error) {
      setStatus(status, error.message || "Failed to load leaderboard.", "error");
    } finally {
      refresh.disabled = false;
    }
  };

  refresh?.addEventListener("click", loadLeaderboard);
  filter?.addEventListener("change", loadLeaderboard);
  await loadLeaderboard();
}

async function initAdminPage() {
  const status = $("adminStatus");
  const usersBody = $("adminUsersBody");
  const solvesBody = $("adminSolvesBody");
  const loadUsersButton = $("loadUsers");
  const loadAllSolvesButton = $("loadAllSolves");

  if (!(await requireAuth())) return;

  setStatus(status, "Verifying admin access...");
  try {
    const verify = await apiFetch("/api/verifyAdmin");
    if (!verify.isAdmin) {
      setStatus(status, "Access denied: admin role required.", "error");
      setTimeout(() => {
        window.location.href = "/profile";
      }, 1200);
      return;
    }
    setStatus(status, "Admin verified.", "success");
  } catch (error) {
    setStatus(status, error.message || "Admin verification failed.", "error");
    return;
  }

  const loadUsers = async () => {
    loadUsersButton.disabled = true;
    setStatus(status, "Loading users...");
    try {
      const payload = await apiFetch("/api/adminActions", {
        method: "POST",
        body: JSON.stringify({ action: "listUsers" }),
      });
      const users = payload.users || [];
      usersBody.innerHTML = users
        .map(
          (user) => `
          <tr>
            <td>${escapeHtml(user.id)}</td>
            <td>${escapeHtml(user.display_name || "-")}</td>
            <td>${escapeHtml(user.email || "-")}</td>
            <td>${escapeHtml(user.role || "user")}</td>
            <td><button class="danger" data-delete-user="${escapeHtml(user.id)}">Delete</button></td>
          </tr>
        `,
        )
        .join("");
      if (!users.length) usersBody.innerHTML = '<tr><td colspan="5">No users found.</td></tr>';
      setStatus(status, "Users loaded.", "success");
    } catch (error) {
      setStatus(status, error.message || "Could not load users.", "error");
    } finally {
      loadUsersButton.disabled = false;
    }
  };

  const loadAllSolves = async () => {
    loadAllSolvesButton.disabled = true;
    setStatus(status, "Loading solves...");
    try {
      const payload = await apiFetch("/api/adminActions", {
        method: "POST",
        body: JSON.stringify({ action: "listSolves" }),
      });
      const solves = payload.solves || [];
      solvesBody.innerHTML = solves
        .map(
          (solve) => `
          <tr>
            <td>${escapeHtml(solve.display_name || solve.email || "-")}</td>
            <td>${escapeHtml(solve.cube_type)}</td>
            <td>${formatTime(solve.time_ms)}</td>
            <td>${formatDate(solve.created_at)}</td>
          </tr>
        `,
        )
        .join("");
      if (!solves.length) solvesBody.innerHTML = '<tr><td colspan="4">No solves found.</td></tr>';
      setStatus(status, "Solves loaded.", "success");
    } catch (error) {
      setStatus(status, error.message || "Could not load solves.", "error");
    } finally {
      loadAllSolvesButton.disabled = false;
    }
  };

  usersBody?.addEventListener("click", async (event) => {
    const target = event.target;
    const id = target.dataset.deleteUser;
    if (!id) return;
    const confirmed = window.confirm("Delete this user profile and related solves?");
    if (!confirmed) return;
    setStatus(status, "Deleting user...");
    try {
      await apiFetch("/api/adminActions", {
        method: "POST",
        body: JSON.stringify({ action: "deleteUser", userId: id }),
      });
      setStatus(status, "User deleted.", "success");
      await loadUsers();
      await loadAllSolves();
    } catch (error) {
      setStatus(status, error.message || "Delete failed.", "error");
    }
  });

  loadUsersButton?.addEventListener("click", loadUsers);
  loadAllSolvesButton?.addEventListener("click", loadAllSolves);

  await loadUsers();
  await loadAllSolves();
}

function initTimerPage() {
  const display = $("timerDisplay");
  const stateLabel = $("timerState");
  const status = $("timerStatus");
  const cubeTypeSelect = $("cubeType");
  const inspectionMode = $("inspectionMode");
  const solvesBody = $("solvesTableBody");

  if (!display || !stateLabel) return;

  let timerStart = 0;
  let timerFrame = null;
  let resetStateTimeout = null;
  let isRunning = false;
  let spaceHeld = false;
  let lockUntil = 0;

  const TIMER_STATES = ["inspection", "ready", "running", "finished"];
  const INPUT_GUARD_MS = 120;
  const FINISH_FLASH_MS = 260;

  const isValidSolve = (solve) => {
    if (!solve || typeof solve !== "object") return false;
    const timeMs = Number(solve.timeMs);
    if (!Number.isFinite(timeMs) || timeMs <= 0) return false;
    if (!String(solve.cubeType || "").trim()) return false;
    const created = new Date(solve.createdAt || "");
    return !Number.isNaN(created.getTime());
  };

  const applyTimerState = (nextState, label) => {
    display.classList.remove(...TIMER_STATES);
    stateLabel.classList.remove(...TIMER_STATES);
    display.classList.add(nextState);
    stateLabel.classList.add(nextState);
    if (label) stateLabel.textContent = label;
  };

  const inspectionLabel = () => (inspectionMode.value === "on" ? "Inspection" : "Ready");

  const setInspectionState = () => {
    applyTimerState("inspection", inspectionLabel());
  };

  const stopTimingLoop = () => {
    if (timerFrame !== null) {
      cancelAnimationFrame(timerFrame);
      timerFrame = null;
    }
  };

  const renderStats = () => {
    const selectedCube = cubeTypeSelect.value;
    const solves = readLocalSolves()
      .filter(isValidSolve)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .filter((s) => s.cubeType === selectedCube);
    const times = solves.map((s) => s.timeMs);
    const ao5 = averageOf(5, times);
    const ao12 = averageOf(12, times);
    $("ao5Value").textContent = ao5 ? formatTime(ao5) : "-";
    $("ao12Value").textContent = ao12 ? formatTime(ao12) : "-";
    $("lastSolveValue").textContent = times[0] ? formatTime(times[0]) : "-";
  };

  const renderTable = () => {
    const solves = readLocalSolves()
      .filter(isValidSolve)
      .sort((a, b) => {
        if (a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
    solvesBody.innerHTML = solves
      .slice(0, 40)
      .map(
        (solve) => `
          <tr>
            <td>${formatTime(solve.timeMs)}</td>
            <td>${escapeHtml(solve.cubeType)}</td>
            <td>${formatDate(solve.createdAt)}</td>
            <td>${solve.synced ? "synced" : "local"}</td>
          </tr>
        `,
      )
      .join("");
    if (!solves.length) {
      solvesBody.innerHTML = '<tr><td colspan="4">No solves recorded yet.</td></tr>';
    }
  };

  const syncSolve = async (solve) => {
    if (!isValidSolve(solve)) return;
    try {
      const session = await supabase?.auth.getSession();
      if (!session?.data?.session) {
        setStatus(status, "Solve saved locally. Login to sync to cloud.");
        return;
      }
      await apiFetch("/api/saveSolve", {
        method: "POST",
        body: JSON.stringify({ cubeType: solve.cubeType, timeMs: solve.timeMs, createdAt: solve.createdAt }),
      });
      const solves = readLocalSolves();
      const idx = solves.findIndex(
        (s) =>
          (solve.id && s.id && String(s.id) === String(solve.id)) ||
          (s.createdAt === solve.createdAt && s.timeMs === solve.timeMs && s.cubeType === solve.cubeType),
      );
      if (idx >= 0) {
        solves[idx].synced = true;
        writeLocalSolves(solves);
        renderTable();
      }
      setStatus(status, "Solve synced successfully.", "success");
    } catch (error) {
      setStatus(status, error.message || "Cloud sync failed. Solve remains local.", "error");
    }
  };

  const updateTimerFrame = () => {
    if (!isRunning) return;
    display.textContent = formatTime(performance.now() - timerStart);
    timerFrame = requestAnimationFrame(updateTimerFrame);
  };

  const startTimer = () => {
    clearTimeout(resetStateTimeout);
    stopTimingLoop();
    display.classList.remove("flash-lock");
    display.textContent = "00:00.000";
    timerStart = performance.now();
    isRunning = true;
    applyTimerState("running", "Solving");
    timerFrame = requestAnimationFrame(updateTimerFrame);
  };

  const stopTimer = () => {
    stopTimingLoop();
    clearTimeout(resetStateTimeout);
    isRunning = false;
    const elapsed = performance.now() - timerStart;
    display.textContent = formatTime(elapsed);
    const solve = {
      id: `${Date.now()}-${Math.round(elapsed)}-${cubeTypeSelect.value}`,
      timeMs: Math.round(elapsed),
      cubeType: cubeTypeSelect.value,
      createdAt: new Date().toISOString(),
      synced: false,
    };
    applyTimerState("finished", "Solve saved");
    display.classList.add("flash-lock");
    pushSolve(solve);
    renderTable();
    renderStats();
    syncSolve(solve);
    resetStateTimeout = setTimeout(() => {
      display.classList.remove("flash-lock");
      setInspectionState();
    }, FINISH_FLASH_MS);
  };

  const isSpaceEvent = (event) => {
    const key = event.key;
    return event.code === "Space" || key === " " || key === "Spacebar" || key === "Space";
  };

  const isTypingTarget = (event) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.isContentEditable) return true;
    const tagName = target?.tagName || document.activeElement?.tagName || "";
    return ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tagName);
  };

  const onSpaceDown = (event) => {
    if (!isSpaceEvent(event)) return;
    if (isTypingTarget(event)) return;
    event.preventDefault();
    if (event.repeat) return;
    const now = performance.now();
    if (now < lockUntil) return;

    if (isRunning) {
      stopTimer();
      lockUntil = now + INPUT_GUARD_MS;
      spaceHeld = false;
      return;
    }

    if (spaceHeld) return;
    spaceHeld = true;
    applyTimerState("ready", "Release to start");
  };

  const onSpaceUp = (event) => {
    if (!isSpaceEvent(event)) return;
    if (isTypingTarget(event)) return;
    event.preventDefault();
    if (!spaceHeld) return;
    spaceHeld = false;
    if (isRunning) return;

    const now = performance.now();
    if (now < lockUntil) return;
    lockUntil = now + INPUT_GUARD_MS;
    startTimer();
  };

  const resetHoldState = () => {
    if (spaceHeld && !isRunning) {
      spaceHeld = false;
      setInspectionState();
    }
  };

  document.addEventListener("keydown", onSpaceDown);
  document.addEventListener("keyup", onSpaceUp);
  window.addEventListener("blur", resetHoldState);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) resetHoldState();
  });

  inspectionMode?.addEventListener("change", () => {
    if (!isRunning && !spaceHeld) setInspectionState();
  });

  cubeTypeSelect?.addEventListener("change", renderStats);

  $("clearSolves")?.addEventListener("click", () => {
    writeLocalSolves([]);
    renderStats();
    renderTable();
    setStatus(status, "Local solves cleared.", "success");
  });

  if (!hasCookieConsent()) {
    setStatus(status, "Cookie consent declined: solves are stored only in memory for this session.");
  }

  setInspectionState();
  renderStats();
  renderTable();
}

function initHomePage() {
  // Home page currently uses static content only.
}

function initPage() {
  buildNavbar();
  initCookieConsent();

  const noConfigPages = ["home", "timer"];
  if (!supabase && !noConfigPages.includes(PAGE)) {
    const status = document.querySelector(".status");
    setStatus(status, "Supabase config missing. Add values in public/config.js.", "error");
  }

  switch (PAGE) {
    case "home":
      initHomePage();
      break;
    case "timer":
      initTimerPage();
      break;
    case "login":
      initLoginPage();
      break;
    case "register":
      initRegisterPage();
      break;
    case "profile":
      initProfilePage();
      break;
    case "leaderboard":
      initLeaderboardPage();
      break;
    case "admin":
      initAdminPage();
      break;
    default:
      break;
  }
}

initPage();
