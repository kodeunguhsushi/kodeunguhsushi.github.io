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

function createPhotoAttachments(form, limit) {
  const input = form.querySelector(".photo-upload input");
  const previews = form.querySelector(".review-photo-previews");
  const count = form.querySelector(".photo-upload-count");
  const hint = form.querySelector(".photo-order-hint");
  const status = form.querySelector(".photo-order-status");
  const dialog = form.closest("dialog");
  const attachments = [];
  let selected = null;
  let drag = null;
  let suppressDragClick = false;

  function movePhoto(from, to) {
    if (from === to) return;
    const [photo] = attachments.splice(from, 1);
    attachments.splice(to, 0, photo);
    selected = null;
    status.textContent = `${from + 1}번 사진을 ${to + 1}번으로 옮겼어요.`;
    render();
    previews.children[to].querySelector(".photo-order").focus({ preventScroll: true });
  }

  function dragScrollStep(position, start, end) {
    const edge = 24;
    if (position >= start && position < start + edge) return -8;
    if (position <= end && position > end - edge) return 8;
    return 0;
  }

  function dragTargetAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    const item = hit?.closest("li");
    if (item?.parentElement === previews) return item;
    if (!previews.contains(hit)) return null;

    // Accept drops in the space between thumbnails.
    let nearest = null;
    let closest = 18;
    for (const tile of previews.children) {
      const rect = tile.getBoundingClientRect();
      const dx = Math.max(rect.left - x, 0, x - rect.right);
      const dy = Math.max(rect.top - y, 0, y - rect.bottom);
      const distance = Math.hypot(dx, dy);
      if (distance < closest) {
        nearest = tile;
        closest = distance;
      }
    }
    return nearest;
  }

  function updateDrag() {
    const { x, y, source, thumbnail } = drag;
    thumbnail.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
    const strip = previews.getBoundingClientRect();
    if (y >= strip.top && y <= strip.bottom && previews.scrollWidth > previews.clientWidth) {
      previews.scrollLeft += dragScrollStep(x, strip.left, strip.right);
    }
    const viewport = dialog.getBoundingClientRect();
    if (x >= viewport.left && x <= viewport.right && dialog.scrollHeight > dialog.clientHeight) {
      dialog.scrollTop += dragScrollStep(y, viewport.top, viewport.bottom);
    }
    const target = dragTargetAt(x, y);
    if (drag.target !== target) {
      drag.target?.classList.remove("photo-drop-target");
      if (target !== source) target?.classList.add("photo-drop-target");
      drag.target = target;
    }
    drag.frame = requestAnimationFrame(updateDrag);
  }

  function clearDrag() {
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    drag.thumbnail?.remove();
    drag.source.classList.remove("photo-drag-source");
    drag.target?.classList.remove("photo-drop-target");
    previews.classList.remove("is-photo-dragging");
    drag = null;
  }

  function startDrag(target, kind, id, x, y) {
    const order = target.closest(".photo-order");
    if (!order || previews.inert || drag) return false;
    suppressDragClick = false;
    drag = { kind, id, order, source: order.parentElement, startX: x, startY: y, x, y, target: null, frame: 0, thumbnail: null };
    return true;
  }

  function moveDrag(x, y) {
    drag.x = x;
    drag.y = y;
    if (drag.thumbnail || Math.hypot(x - drag.startX, y - drag.startY) < 7) return;
    const image = drag.order.querySelector("img");
    const thumbnail = image.cloneNode();
    thumbnail.className = "photo-drag-preview";
    thumbnail.setAttribute("aria-hidden", "true");
    thumbnail.style.width = `${image.offsetWidth}px`;
    thumbnail.style.height = `${image.offsetHeight}px`;
    drag.thumbnail = thumbnail;
    previews.classList.add("is-photo-dragging");
    drag.source.classList.add("photo-drag-source");
    dialog.append(thumbnail);
    updateDrag();
  }

  function dropDrag(x, y) {
    if (!drag.thumbnail) {
      const { kind, order } = drag;
      clearDrag();
      if (kind === "touch" && order.contains(document.elementFromPoint(x, y))) order.click();
      return;
    }
    const items = [...previews.children];
    const from = items.indexOf(drag.source);
    const to = items.indexOf(dragTargetAt(x, y));
    suppressDragClick = drag.kind === "pointer";
    clearDrag();
    if (from !== -1 && to !== -1) movePhoto(from, to);
  }

  function usesTouchEvents(event) {
    return event.pointerType === "touch" && typeof TouchEvent === "function";
  }

  previews.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || usesTouchEvents(event)) return;
    suppressDragClick = false;
    if (startDrag(event.target, "pointer", event.pointerId, event.clientX, event.clientY)) {
      drag.order.setPointerCapture(event.pointerId);
    }
  });
  previews.addEventListener("pointermove", (event) => {
    if (drag?.kind === "pointer" && drag.id === event.pointerId) moveDrag(event.clientX, event.clientY);
  });
  previews.addEventListener("pointerup", (event) => {
    if (drag?.kind === "pointer" && drag.id === event.pointerId) dropDrag(event.clientX, event.clientY);
  });

  function cancelPointerDrag(event) {
    if (drag?.kind === "pointer" && drag.id === event.pointerId) clearDrag();
  }
  previews.addEventListener("pointercancel", cancelPointerDrag);
  previews.addEventListener("lostpointercapture", cancelPointerDrag);

  function changedDragTouch(event) {
    if (drag?.kind !== "touch") return null;
    return Array.from(event.changedTouches).find((touch) => touch.identifier === drag.id);
  }
  // Handle touch directly so in-app browsers cannot turn a photo drag into a page swipe.
  previews.addEventListener("touchstart", (event) => {
    const touch = event.changedTouches[0];
    if (event.touches.length === 1 && startDrag(touch.target, "touch", touch.identifier, touch.clientX, touch.clientY)) {
      event.preventDefault();
    }
  }, { passive: false });
  previews.addEventListener("touchmove", (event) => {
    const touch = changedDragTouch(event);
    if (!touch) return;
    event.preventDefault();
    moveDrag(touch.clientX, touch.clientY);
  }, { passive: false });
  previews.addEventListener("touchend", (event) => {
    const touch = changedDragTouch(event);
    if (!touch) return;
    event.preventDefault();
    dropDrag(touch.clientX, touch.clientY);
  }, { passive: false });
  previews.addEventListener("touchcancel", (event) => {
    if (changedDragTouch(event)) clearDrag();
  });

  previews.addEventListener("click", (event) => {
    if (!suppressDragClick || event.detail === 0) return;
    suppressDragClick = false;
    event.preventDefault();
    event.stopPropagation();
  }, true);

  function render() {
    const canReorder = attachments.length > 1;
    count.textContent = `${attachments.length}/${limit}`;
    input.disabled = previews.inert || attachments.length >= limit;
    previews.hidden = attachments.length === 0;
    hint.hidden = !canReorder;
    previews.replaceChildren(...attachments.map((attachment, index) => {
      const item = document.createElement("li");
      const image = document.createElement("img");
      const position = index + 1;
      image.draggable = false;
      image.alt = canReorder ? "" : `첨부 사진 ${position}`;
      setClubImage(image, attachment.url);
      if (canReorder) {
        const order = document.createElement("button");
        order.type = "button";
        order.className = "photo-order";
        order.setAttribute("aria-label", `${position}번 사진`);
        order.setAttribute("aria-pressed", String(selected === attachment));
        const number = document.createElement("span");
        number.textContent = position;
        number.setAttribute("aria-hidden", "true");
        order.append(image, number);
        order.addEventListener("click", () => {
          if (selected === attachment) {
            selected = null;
            status.textContent = "사진 선택을 취소했어요.";
          } else if (selected) {
            movePhoto(attachments.indexOf(selected), index);
            return;
          } else {
            selected = attachment;
            status.textContent = `${position}번 사진을 선택했어요. 옮길 위치를 눌러 주세요.`;
          }
          render();
          previews.children[index].querySelector(".photo-order").focus({ preventScroll: true });
        });
        item.append(order);
      } else {
        item.append(image);
      }

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "photo-remove";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `첨부 사진 ${position} 빼기`);
      remove.addEventListener("click", () => {
        attachments.splice(index, 1);
        if (attachment.file) URL.revokeObjectURL(attachment.url);
        if (selected === attachment || attachments.length < 2) {
          selected = null;
          status.textContent = "";
        }
        render();
        const next = Math.min(index, attachments.length - 1);
        (previews.children[next]?.querySelector(".photo-remove") || input).focus();
      });
      item.append(remove);
      return item;
    }));
  }

  return {
    get count() { return attachments.length; },
    add(files) {
      for (const file of files) attachments.push({ file, url: URL.createObjectURL(file) });
      render();
    },
    reset(urls = []) {
      clearDrag();
      suppressDragClick = false;
      for (const { file, url } of attachments.splice(0)) {
        if (file) URL.revokeObjectURL(url);
      }
      for (const url of urls) attachments.push({ url });
      selected = null;
      status.textContent = "";
      render();
    },
    setBusy(busy) {
      if (busy) clearDrag();
      previews.inert = busy;
      input.disabled = busy || attachments.length >= limit;
    },
    async encode() {
      const photos = [];
      for (const { file, url } of attachments) photos.push(file ? await makePhoto(file) : url);
      return photos;
    },
  };
}
