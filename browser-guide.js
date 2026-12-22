const browserGuideReady = (async () => {
  const agent = navigator.userAgent;
  const isKakaoTalk = /KAKAOTALK/i.test(agent);
  const isInAppBrowser = isKakaoTalk || /Instagram|FBAN\/|FBAV\/|\bLine\/|NAVER\(inapp|;\s*wv\)/i.test(agent);
  if (!isInAppBrowser) return;

  const currentUrl = new URL(location.href);
  if (currentUrl.searchParams.has("manage") || !await browserAccessReady) return;
  if (!browserAccess.required && (currentUrl.searchParams.has("login") || readSignIn())) return;

  const guide = document.getElementById("browser-guide");
  if (typeof guide?.showModal !== "function") return;

  const seenKey = "godeungeo-browser-guide-seen";
  try {
    if (localStorage.getItem(seenKey)) return;
  } catch {
    // The guide is still available if this browser disables storage.
  }

  function markGuideSeen() {
    try {
      localStorage.setItem(seenKey, "1");
    } catch {
      // Dismissing the guide still works without storage.
    }
  }

  const instructions = document.getElementById("browser-guide-instructions");
  if (isKakaoTalk && /Android/i.test(agent)) {
    instructions.textContent = "카카오톡 화면 오른쪽 아래 ⋮ 메뉴에서 ‘다른 브라우저로 열기’를 선택하세요.";
  } else if (isKakaoTalk && /iPhone|iPad|iPod/i.test(agent)) {
    instructions.textContent = "카카오톡 화면 위쪽의 주소를 눌러 ‘다른 브라우저로 열기’를 찾아보세요. 메뉴가 보이지 않으면 링크를 복사해 주세요.";
  }

  const status = document.getElementById("browser-guide-status");
  const manualCopy = document.getElementById("browser-guide-manual-copy");
  const linkInput = document.getElementById("browser-guide-link");
  document.getElementById("browser-guide-copy").addEventListener("click", async () => {
    status.hidden = false;
    try {
      await navigator.clipboard.writeText(currentUrl.href);
      manualCopy.hidden = true;
      status.textContent = "링크를 복사했어요. 평소 쓰는 브라우저의 주소창에 붙여넣으세요.";
    } catch {
      manualCopy.hidden = false;
      linkInput.value = currentUrl.href;
      linkInput.focus();
      linkInput.select();
      status.textContent = "주소를 길게 눌러 복사한 뒤 평소 쓰는 브라우저에서 열어 주세요.";
    }
  });
  guide.addEventListener("click", markGuideSeen, { once: true });
  const dismissed = new Promise((resolve) => {
    guide.addEventListener("close", () => {
      markGuideSeen();
      resolve();
    }, { once: true });
  });
  guide.showModal();
  await dismissed;
})().catch(() => {});
