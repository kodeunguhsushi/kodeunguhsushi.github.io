const joinForm = document.querySelector("#join-form");
const joinFields = document.querySelector("#join-fields");
const joinName = document.querySelector("#join-name");
const joinPhoto = document.querySelector("#join-photo");
const joinPhotoCount = document.querySelector("#join-photo-count");
const joinMonth = document.querySelector("#join-month");
const joinDay = document.querySelector("#join-day");
const joinPreview = document.querySelector("#join-preview");
const joinError = document.querySelector("#join-error");
const joinSubmit = document.querySelector("#join-submit");
let photoPreviewUrl = "";
setupBirthdaySelectors(joinMonth, joinDay);

function updateJoinPreview() {
  const initial = Array.from(joinName.value.trim())[0] || "";
  const photo = photoPreviewUrl || (initial ? "" : "./mackerel-sushi.png");
  avatar(joinPreview, { initial, photo }, "profile-preview");
  joinPhotoCount.textContent = photoPreviewUrl ? "1/1" : "0/1";
}

joinName.addEventListener("input", updateJoinPreview);
joinPhoto.addEventListener("change", () => {
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = "";
  const file = joinPhoto.files[0];
  joinError.textContent = "";
  if (file && !isSupportedPhoto(file)) {
    joinError.textContent = unsupportedPhotoMessage;
    joinPhoto.value = "";
  } else if (file) {
    photoPreviewUrl = URL.createObjectURL(file);
  }
  updateJoinPreview();
});

joinForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (joinSubmit.disabled) return;
  joinError.textContent = "";
  const name = joinName.value.trim();
  if (!name) {
    joinError.textContent = "닉네임을 입력해 주세요.";
    joinName.focus();
    return;
  }
  const month = Number(joinMonth.value);
  const day = Number(joinDay.value);
  if (!day || day > (daysInMonth[month - 1] || 0)) {
    joinError.textContent = "생일의 월과 일을 선택해 주세요.";
    (month ? joinDay : joinMonth).focus();
    return;
  }

  const file = joinPhoto.files[0];
  joinFields.disabled = true;
  joinSubmit.disabled = true;
  let photo;
  try {
    photo = file ? await makePhoto(file, 320) : "";
  } catch {
    joinError.textContent = "사진을 읽지 못했어요. 다른 사진을 선택해 주세요.";
    joinFields.disabled = false;
    joinSubmit.disabled = false;
    joinPhoto.focus();
    return;
  }

  try {
    await cloudMembers.create({ name, photo, month, day });
  } catch (error) {
    joinError.textContent = error.code === "23505"
      ? "이미 가입한 정보예요. 로그인에서 이름과 생일을 입력해 주세요."
      : "가입 신청을 저장하지 못했어요. 이미 로그인했다면 먼저 로그아웃해 주세요.";
    joinFields.disabled = false;
    joinSubmit.disabled = false;
    return;
  }
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  joinForm.hidden = true;
  document.querySelector("#join-intro").hidden = true;
  document.querySelector("#join-complete").hidden = false;
  document.querySelector("#join-complete a").focus();
});

updateJoinPreview();
browserAccessReady.then((allowed) => { joinSubmit.disabled = !allowed; }).catch(() => {
  joinError.textContent = "서버에 연결하지 못했어요. 새로고침해 주세요.";
});
