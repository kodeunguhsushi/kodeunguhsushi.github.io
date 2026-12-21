const storageKey = "godeungeo-sushi-v1";
const accountKey = "godeungeo-sushi-account-v1";
const legacyStorageKey = "steplog-review-sample-v1";
const legacyAccountKey = "hanip-demo-account";
const managerProfileHash = "oi4S0NLdskEFpOVpmZ74ZSYDXiGuhzgI7IerNDUmQes=";
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxPhotoUploadMB = 20;
const maxImageBytes = maxPhotoUploadMB * 1024 * 1024;
const maxStoredPhotoBytes = 100_000;
const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const unsupportedPhotoMessage = `${maxPhotoUploadMB}MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.`;
let supportsWebPEncoding;

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(value?.posts)) return value;
  } catch {
    // The site can still open when local storage is unavailable.
  }
  return { posts: [] };
}

function updateSaved(update) {
  const state = update(readSaved());
  localStorage.setItem(storageKey, JSON.stringify(state));
  return state;
}

function readSignIn() {
  try {
    return localStorage.getItem(accountKey) || null;
  } catch {
    return null;
  }
}

function storeSignIn(account) {
  try {
    // Retain an explicit logout so an older tab cannot restore its previous login.
    localStorage.setItem(accountKey, account || "");
    return true;
  } catch {
    return false;
  }
}

async function isManagerProfileId(account) {
  if (!account?.startsWith("member-")) return false;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(account));
  return btoa(String.fromCharCode(...new Uint8Array(digest))) === managerProfileHash;
}

async function clearTestProfileData() {
  if (localStorage.getItem(storageKey) === null) {
    const oldData = localStorage.getItem(legacyStorageKey);
    const oldState = oldData ? JSON.parse(oldData) : null;
    const members = Object.entries(oldState?.members || {});
    const matches = await Promise.all(members.map(([account]) => isManagerProfileId(account)));
    const manager = members[matches.indexOf(true)];
    const clean = { posts: [] };
    if (manager) {
      const [account, profile] = manager;
      clean.members = {
        [account]: { ...profile, ...oldState.profiles?.[account], approval: "approved" },
      };
    }
    if (localStorage.getItem(storageKey) === null) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(clean));
      } catch (error) {
        if (!oldData || error.name !== "QuotaExceededError") throw error;
        localStorage.setItem(legacyStorageKey, JSON.stringify(clean));
        localStorage.setItem(storageKey, JSON.stringify(clean));
      }
    }
  }

  localStorage.removeItem(legacyStorageKey);
  try {
    const tabAccount = sessionStorage.getItem(accountKey);
    const oldAccount = sessionStorage.getItem(legacyAccountKey);
    const members = readSaved().members || {};
    if (localStorage.getItem(accountKey) === null) {
      if (Object.hasOwn(members, tabAccount) && members[tabAccount].approval !== "pending") {
        storeSignIn(tabAccount);
      } else if (Object.hasOwn(members, oldAccount) && await isManagerProfileId(oldAccount)
        && localStorage.getItem(accountKey) === null) {
        storeSignIn(oldAccount);
      }
    }
    sessionStorage.removeItem(accountKey);
    sessionStorage.removeItem(legacyAccountKey);
    sessionStorage.removeItem("godeungeo-map-review-signup");
  } catch {
    // If session storage is unavailable, the preserved profile can still be selected again.
  }
}

const profileDataReady = clearTestProfileData().then(() => true, () => false);

function setupBirthdaySelectors(monthSelect, daySelect) {
  for (let month = 1; month <= 12; month++) {
    monthSelect.add(new Option(`${month}월`, String(month)));
  }

  function updateDays() {
    const previous = daySelect.value;
    const lastDay = daysInMonth[Number(monthSelect.value) - 1] || 0;
    daySelect.options.length = 1;
    for (let day = 1; day <= lastDay; day++) {
      daySelect.add(new Option(`${day}일`, String(day)));
    }
    daySelect.value = Number(previous) <= lastDay ? previous : "";
    daySelect.disabled = lastDay === 0;
  }

  monthSelect.addEventListener("change", updateDays);
  updateDays();
  return updateDays;
}

function matchesMemberLogin(profile, name, month, day) {
  const signupName = profile.signupName ?? profile.name;
  return signupName?.normalize() === name.normalize()
    && Number(profile.birthday?.month) === month
    && Number(profile.birthday?.day) === day;
}

function avatar(element, profile, size = "") {
  element.className = ["avatar", size, profile.color].filter(Boolean).join(" ");
  element.textContent = profile.initial;
  if (profile.photo) {
    const image = document.createElement("img");
    image.src = profile.photo;
    image.alt = "";
    element.replaceChildren(image);
  }
}

function isSupportedPhoto(file) {
  return imageTypes.includes(file.type) && file.size <= maxImageBytes;
}

function encodePhotoCanvas(canvas, quality = 0.80) {
  const jpeg = canvas.toDataURL("image/jpeg", quality - 0.02);
  if (supportsWebPEncoding === undefined) {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    supportsWebPEncoding = probe.toDataURL("image/webp").startsWith("data:image/webp;");
  }
  if (!supportsWebPEncoding) return jpeg;

  const webp = canvas.toDataURL("image/webp", quality);
  return webp.startsWith("data:image/webp;") && webp.length < jpeg.length ? webp : jpeg;
}

function storedPhotoSize(dataUrl) {
  const encodedLength = dataUrl.length - dataUrl.indexOf(",") - 1;
  const padding = dataUrl.endsWith("==") ? 2 : Number(dataUrl.endsWith("="));
  return encodedLength * 3 / 4 - padding;
}

async function makePhoto(file, maxSize = 1100) {
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    function encode() {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return encodePhotoCanvas(canvas);
    }
    let photo = encode();
    if (storedPhotoSize(photo) > maxStoredPhotoBytes) photo = encodePhotoCanvas(canvas, 0.72);
    let bytes = storedPhotoSize(photo);
    while (bytes > maxStoredPhotoBytes) {
      if (Math.max(canvas.width, canvas.height) === 1) throw new Error("Photo exceeds the storage limit");
      scale *= Math.min(0.85, Math.sqrt(maxStoredPhotoBytes / bytes));
      photo = encode();
      bytes = storedPhotoSize(photo);
    }
    return photo;
  } finally {
    bitmap.close();
  }
}
