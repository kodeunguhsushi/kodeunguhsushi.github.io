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
const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
let photoPreviewUrl = "";

for (let month = 1; month <= 12; month++) {
  joinMonth.add(new Option(`${month}월`, String(month)));
}

function updateDays() {
  const previous = joinDay.value;
  const lastDay = daysInMonth[Number(joinMonth.value) - 1] || 0;
  joinDay.options.length = 1;
  for (let day = 1; day <= lastDay; day++) {
    joinDay.add(new Option(`${day}일`, String(day)));
  }
  joinDay.value = Number(previous) <= lastDay ? previous : "";
  joinDay.disabled = lastDay === 0;
}

function updateJoinPreview() {
  const initial = Array.from(joinName.value.trim())[0] || "";
  const photo = photoPreviewUrl || (initial ? "" : "./mackerel-sushi.png");
  avatar(joinPreview, { initial, photo }, "profile-preview");
  joinPhotoCount.textContent = photoPreviewUrl ? "1/1" : "0/1";
}

joinMonth.addEventListener("change", updateDays);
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

  const account = "member-" + crypto.randomUUID();
  try {
    updateSaved((state) => ({
      ...state,
      members: {
        ...state.members,
        [account]: { name, photo, birthday: { month, day }, approval: "pending", requestedAt: new Date().toISOString() },
      },
    }));
  } catch {
    joinError.textContent = "브라우저에 프로필을 저장하지 못했어요. 저장 공간이나 사이트 설정을 확인해 주세요.";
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

updateDays();
updateJoinPreview();
profileDataReady.then((ready) => {
  joinSubmit.disabled = !ready;
  if (!ready) joinError.textContent = "브라우저 저장 공간을 확인한 후 새로고침해 주세요.";
});
