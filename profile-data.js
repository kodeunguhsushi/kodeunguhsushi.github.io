const storageKey = "steplog-review-sample-v1";
const accountKey = "hanip-demo-account";
const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageBytes = 15 * 1024 * 1024;
let supportsWebPEncoding;

function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Array.isArray(value?.posts) && value.replies) return value;
  } catch {
    // The sample can still be previewed when local storage is unavailable.
  }
  return { posts: [], replies: {} };
}

function updateSaved(update) {
  const state = update(readSaved());
  localStorage.setItem(storageKey, JSON.stringify(state));
  return state;
}

function readSignIn() {
  try {
    return sessionStorage.getItem(accountKey);
  } catch {
    return null;
  }
}

function storeSignIn(account) {
  try {
    if (account) sessionStorage.setItem(accountKey, account);
    else sessionStorage.removeItem(accountKey);
    return true;
  } catch {
    return false;
  }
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

function encodePhotoCanvas(canvas) {
  const jpeg = canvas.toDataURL("image/jpeg", 0.78);
  if (supportsWebPEncoding === undefined) {
    const probe = document.createElement("canvas");
    probe.width = probe.height = 1;
    supportsWebPEncoding = probe.toDataURL("image/webp").startsWith("data:image/webp;");
  }
  if (!supportsWebPEncoding) return jpeg;

  const webp = canvas.toDataURL("image/webp", 0.80);
  return webp.startsWith("data:image/webp;") && webp.length < jpeg.length ? webp : jpeg;
}

async function makePhoto(file, maxSize = 1100, maxEncodedLength = Infinity) {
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
    while (photo.length > maxEncodedLength && Math.max(canvas.width, canvas.height) > 1) {
      scale *= Math.min(0.85, Math.sqrt(maxEncodedLength / photo.length));
      photo = encode();
    }
    return photo;
  } finally {
    bitmap.close();
  }
}
