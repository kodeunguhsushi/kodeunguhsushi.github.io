const browserAccessDialog = document.getElementById("browser-access-dialog");
const browserAccessForm = document.getElementById("browser-access-form");
const browserAccessInput = document.getElementById("browser-access-code");
const browserAccessError = document.getElementById("browser-access-error");
const managementAccessForm = document.getElementById("management-browser-access-form");
const browserPassKey = "godeungeo-browser-access";
const accessPageParams = new URL(location.href).searchParams;
const isAccessManagement = accessPageParams.get("manage") === "1";
let browserAccess = { required: false, expires_at: null };
let browserExpiryTimer;
let browserAccessCheck;
let browserPassRestored = false;
const downloadedClubPhotos = new Map();
const protectedPhotoPrefix = cloudClient?.storage.from("sushi-photos").getPublicUrl("").data.publicUrl.replace(/\/?$/, "/");

function cachedBrowserPass() {
  try {
    return JSON.parse(localStorage.getItem(browserPassKey));
  } catch {
    return null;
  }
}

function rememberBrowserPass(receipt) {
  try {
    localStorage.setItem(browserPassKey, JSON.stringify({
      token: receipt.token, expires_at: receipt.expires_at,
    }));
  } catch {
    // The verified session remains usable in this browser tab.
  }
}

async function ensureAccessSession() {
  const { session } = await cloudRequest(cloudClient.auth.getSession());
  if (!session) await cloudRequest(cloudClient.auth.signInAnonymously());
}

function browserCanView() {
  return !browserAccess.required || Date.parse(browserAccess.expires_at) > Date.now();
}

function applyBrowserAccess(status) {
  browserAccess = status;
  clearTimeout(browserExpiryTimer);
  if (status.required && browserCanView()) {
    browserExpiryTimer = setTimeout(lockExpiredBrowser, Math.max(0, Date.parse(status.expires_at) - Date.now()));
  }
}

function checkBrowserAccess(initialStatus) {
  if (browserAccessCheck) return browserAccessCheck;
  browserAccessCheck = (async () => {
    let status = initialStatus ?? await cloudRequest(cloudClient.rpc("sushi_browser_access"));
    const receipt = cachedBrowserPass();
    if (status.required && !status.expires_at && Date.parse(receipt?.expires_at) > Date.now()) {
      await ensureAccessSession();
      const restored = await cloudRequest(cloudClient.rpc("sushi_restore_browser_pass", { p_token: receipt.token }));
      if (restored) {
        browserPassRestored = true;
        status = await cloudRequest(cloudClient.rpc("sushi_browser_access"));
      }
    }
    applyBrowserAccess(status);
    return browserCanView();
  })().finally(() => { browserAccessCheck = null; });
  return browserAccessCheck;
}

function showBrowserAccessGate() {
  document.body.classList.add("browser-access-locked");
  if (!browserAccessDialog.open) browserAccessDialog.showModal();
}

function lockExpiredBrowser() {
  document.body.classList.add("browser-access-locked");
  for (const objectUrl of downloadedClubPhotos.values()) objectUrl.then(URL.revokeObjectURL).catch(() => {});
  downloadedClubPhotos.clear();
  location.reload();
}

browserAccessDialog.addEventListener("cancel", (event) => event.preventDefault());
browserAccessForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = browserAccessForm.querySelector("button[type=submit]");
  if (submit.disabled) return;
  submit.disabled = true;
  browserAccessError.hidden = true;
  try {
    await ensureAccessSession();
    const receipt = await cloudRequest(cloudClient.rpc("sushi_verify_browser_pin", { p_pin: browserAccessInput.value }));
    if (receipt.result === "ok") {
      rememberBrowserPass(receipt);
      browserAccessForm.reset();
      location.reload();
      return;
    }
    if (receipt.result === "disabled") {
      location.reload();
      return;
    }
    browserAccessError.textContent = receipt.result === "limited"
      ? "시도가 많아요. 잠시 후 다시 시도하거나 관리자에게 문의해 주세요."
      : "비밀번호가 맞지 않아요. 공지된 네 자리를 확인해 주세요.";
  } catch {
    browserAccessError.textContent = "서버에 연결하지 못했어요. 다시 시도해 주세요.";
  } finally {
    submit.disabled = false;
  }
  browserAccessError.hidden = false;
  browserAccessInput.select();
});

managementAccessForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = managementAccessForm.querySelector("button[type=submit]");
  const message = document.getElementById("management-browser-access-status");
  if (submit.disabled) return;
  submit.disabled = true;
  message.textContent = "";
  try {
    const input = document.getElementById("management-browser-access-code");
    const receipt = await cloudRequest(cloudClient.rpc("sushi_set_browser_pin", { p_pin: input.value }));
    rememberBrowserPass(receipt);
    managementAccessForm.reset();
    location.replace("./?manage=1&access=saved");
  } catch {
    message.textContent = "비밀번호를 저장하지 못했어요. 다시 시도해 주세요.";
  } finally {
    submit.disabled = false;
  }
});

async function loadFeedStartup() {
  const { session } = await cloudRequest(cloudClient.auth.getSession());
  const response = await cloudRequest(cloudClient.rpc("sushi_feed_startup"));
  const { session: current } = await cloudRequest(cloudClient.auth.getSession());
  if (session?.access_token !== current?.access_token || typeof response?.access?.required !== "boolean") return null;
  return { ...response, accessToken: current?.access_token };
}

const usesFeedStartup = document.getElementById("review-list") && !isAccessManagement
  && !accessPageParams.has("author") && !["notifications", "my-comments"].includes(accessPageParams.get("tab"));
const feedStartupRequest = usesFeedStartup ? loadFeedStartup().catch(() => null) : Promise.resolve(null);
const browserAccessReady = feedStartupRequest.then((startup) => checkBrowserAccess(startup?.access)).then((allowed) => {
  if (!allowed && !isAccessManagement) showBrowserAccessGate();
  return allowed;
});

async function checkVisibleBrowserPass() {
  if (document.hidden || !browserCanView()) return;
  try {
    if (!await checkBrowserAccess()) lockExpiredBrowser();
  } catch {
    // The local deadline still locks this page if the server is temporarily unreachable.
  }
}

document.addEventListener("visibilitychange", checkVisibleBrowserPass);
window.addEventListener("pageshow", ({ persisted }) => {
  if (persisted && browserAccess.required && !browserCanView()) lockExpiredBrowser();
});
setInterval(checkVisibleBrowserPass, 60000);


function createClubPhoto(source, alt = "", eager = false) {
  const frame = document.createElement("span");
  frame.className = "club-photo";
  frame.dataset.photoState = "loading";
  const image = document.createElement("img");
  image.alt = alt;
  image.loading = eager ? "eager" : "lazy";
  image.draggable = false;
  const status = document.createElement("span");
  status.className = "club-photo-status";
  status.setAttribute("role", "status");
  status.textContent = "사진 로딩 중";
  frame.append(image, status);
  setClubImage(image, source, eager, (loaded) => {
    frame.dataset.photoState = loaded ? "ready" : "error";
    status.hidden = loaded;
    if (!loaded) status.textContent = "사진을 불러오지 못했어요.";
  });
  return { frame, image };
}

function setClubImage(image, source, eager = false, onSettled) {
  if (onSettled) {
    image.addEventListener("load", () => onSettled(true), { once: true });
    image.addEventListener("error", () => onSettled(false), { once: true });
  }
  if (!browserAccess.required || !protectedPhotoPrefix || !source.startsWith(protectedPhotoPrefix)) {
    image.src = source;
    return;
  }
  if (!browserCanView()) {
    onSettled?.(false);
    return;
  }
  const path = source.slice(protectedPhotoPrefix.length).replace(/^\//, "");
  const load = () => {
    if (!downloadedClubPhotos.has(path)) {
      const download = downloadClubPhoto(path).then((blob) => URL.createObjectURL(blob));
      downloadedClubPhotos.set(path, download);
      download.catch(() => downloadedClubPhotos.delete(path));
    }
    downloadedClubPhotos.get(path).then((url) => {
      if (browserCanView()) image.src = url;
      else onSettled?.(false);
    }).catch(() => onSettled?.(false));
  };
  if (eager || typeof IntersectionObserver !== "function") {
    load();
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    load();
  }, { rootMargin: "150px" });
  observer.observe(image.parentElement || image);
}
