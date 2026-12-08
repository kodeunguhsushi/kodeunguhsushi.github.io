const people = {
  bom: { name: "보리", initial: "보", color: "" },
  sol: { name: "노을", initial: "노", color: "solar" },
  crew: { name: "리뷰 운영진", initial: "운", color: "staff" },
};

const catalog = [
  {
    id: "demo-bom", author: "bom", date: "2026-12-08T09:00:00+09:00",
    restaurant: "모퉁이국수집",
    title: "비 오는 날 생각나는 잔치국수",
    body: "멸치 국물이 깔끔해서 마지막까지 따뜻하게 먹었어요. 혼자 점심 먹기 편했고, 다음엔 비빔국수도 먹어 보고 싶어요.",
    photos: ["./noodles.jpg"],
  },
  {
    id: "demo-sol", author: "sol", date: "2026-12-08T08:00:00+09:00",
    restaurant: "다정한 저녁식당",
    title: "밥 한 공기 금방 비우는 된장찌개",
    body: "두부랑 애호박이 푸짐하게 들어 있었어요. 점심엔 손님이 많아서 둘이 조금 일찍 가니 바로 앉을 수 있었어요.",
    photos: [],
  },
];
const initialReplies = {
  "demo-bom": ["혼자 점심 먹기 편한지 궁금했는데, 자리 이야기까지 남겨 주셔서 고마워요!"],
  "demo-sol": ["점심에 가는 분들께 도움이 되겠어요. 방문 시간까지 알려 주셔서 감사합니다!"],
};
let saved = readSaved();
const previousAccount = readSignIn();
let activeAccount = hasAccount(previousAccount) ? previousAccount : null;

let reviewView = "mine";

const byId = (id) => document.getElementById(id);
const accountTrigger = byId("account-trigger");
const headerAvatar = byId("account-avatar");
const accountDialog = byId("account-dialog");
const accountList = byId("account-list");
const accountOptionTemplate = byId("account-option-template");
const signOut = byId("sign-out");
const reviewViewButtons = [...document.querySelectorAll("[data-view]")];
const reviewList = byId("review-list");
const reviewTemplate = byId("review-template");
const reviewDialog = byId("review-dialog");
const photoDialog = byId("photo-dialog");
const reviewForm = byId("review-form");
const restaurantInput = byId("review-restaurant");
const restaurantSearchButton = byId("review-restaurant-search");
const restaurantSearchStatus = byId("review-restaurant-status");
const restaurantDetailLink = byId("review-restaurant-details");
const restaurantSelection = byId("review-selected-place");
const restaurantResults = byId("review-restaurant-results");
const profileDialog = byId("profile-dialog");
const profileForm = byId("profile-form");
const profileNameInput = byId("profile-display-name");
const profilePictureInput = byId("profile-picture");
const profilePreview = byId("profile-preview");
const profileError = byId("profile-error");
const photoInput = byId("review-images");
const announce = byId("announcement");
const formatter = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });
let profilePreviewUrl = "";
let restaurantSearchTimer;
let restaurantSearchVersion = 0;
let selectedReviewPlace = null;
const reviewPlaceNames = new Map();

function kakaoPlaceUrl(placeId) {
  return /^\d+$/.test(placeId) ? "https://place.map.kakao.com/" + placeId : "";
}

function getReviewMapPlaces(provider = "kakao") {
  return saved.posts
    .filter((review) => (review.placeProvider || "kakao") === provider && review.placeId && review.placeQuery)
    .map((review) => ({ id: String(review.placeId), query: review.placeQuery }));
}

function showReviewPlaceName(place) {
  const id = String(place.id);
  reviewPlaceNames.set(id, place.place_name);
  for (const link of reviewList.querySelectorAll("[data-review-place-id]")) {
    if (link.dataset.reviewPlaceId === id) updateReviewPlaceLink(link, place.place_name);
  }
}

function updateReviewPlaceLink(link, name) {
  link.textContent = name;
  const mapName = link.dataset.reviewPlaceProvider === "google" ? "구글맵" : "카카오맵";
  link.setAttribute("aria-label", name + " " + mapName + "에서 보기");
}

function clearRestaurantResults() {
  clearTimeout(restaurantSearchTimer);
  restaurantSearchVersion++;
  restaurantResults.hidden = true;
  restaurantResults.replaceChildren();
  restaurantSearchStatus.textContent = "";
  restaurantDetailLink.hidden = true;
  restaurantDetailLink.removeAttribute("href");
  restaurantSelection.hidden = true;
  restaurantSelection.replaceChildren();
}

function orientRestaurantResults() {
  const search = restaurantResults.firstElementChild;
  const width = restaurantResults.clientWidth;
  if (!search || !width) return;
  const orientation = width < 360 ? "horizontal" : "vertical";
  if (search.getAttribute("orientation") !== orientation) search.setAttribute("orientation", orientation);
}

new ResizeObserver(orientRestaurantResults).observe(restaurantResults);

async function searchRestaurants() {
  clearRestaurantResults();
  const query = restaurantInput.value.trim();
  if (!query) {
    restaurantInput.focus();
    return;
  }
  const version = restaurantSearchVersion;
  const unavailable = "구글맵 검색을 불러오지 못했어요. 다시 검색하거나 음식점 이름을 직접 입력해 주세요.";
  restaurantSearchStatus.textContent = "구글맵에서 검색하고 있어요.";
  try {
    const search = await googleRestaurantSearch(query, { includePreview: true });
    if (version !== restaurantSearchVersion) return;
    search.addEventListener("gmp-load", () => {
      if (version !== restaurantSearchVersion) return;
      restaurantSearchStatus.textContent = search.places?.length
        ? "구글맵 검색 결과에서 매장을 선택해 주세요."
        : "검색 결과가 없어요. 음식점 이름을 직접 입력해 후기를 남길 수 있어요.";
    });
    search.addEventListener("gmp-error", () => {
      if (version === restaurantSearchVersion) restaurantSearchStatus.textContent = unavailable;
    });
    search.addEventListener("gmp-select", ({ place }) => {
      if (version !== restaurantSearchVersion || !place?.id) return;
      selectedReviewPlace = {
        query,
        place: { id: place.id, location: place.location, place_name: query, provider: "google" },
      };
      clearRestaurantResults();
      restaurantSearchStatus.textContent = "매장을 선택했어요.";
      restaurantDetailLink.href = googlePlaceUrl(place.id, query);
      restaurantDetailLink.hidden = false;
      restaurantSelection.append(googlePlaceDetails(place.id, ["name", "address", "media", "rating", "attribution"]));
      restaurantSelection.hidden = false;
      restaurantInput.focus();
    });
    restaurantResults.append(search);
    restaurantResults.hidden = false;
    orientRestaurantResults();
  } catch {
    if (version === restaurantSearchVersion) restaurantSearchStatus.textContent = unavailable;
  }
}

function scheduleRestaurantSearch(event) {
  selectedReviewPlace = null;
  clearRestaurantResults();
  if (!event.isComposing && restaurantInput.value.trim().length >= 2) {
    restaurantSearchTimer = setTimeout(searchRestaurants, 350);
  }
}

function hasAccount(account) {
  return Object.hasOwn(people, account) || Object.hasOwn(saved.members || {}, account);
}

function displayProfile(id) {
  const original = Object.hasOwn(people, id) ? people[id] : saved.members?.[id] || { name: "참가자" };
  const edited = saved.profiles?.[id];
  const profile = { ...original, ...edited };
  const initial = (!edited && original.initial) || Array.from(profile.name)[0];
  return { ...profile, initial };
}

function renderBirthday(element, birthday) {
  element.hidden = !birthday;
  element.textContent = birthday ? `생일 ${birthday.month}월 ${birthday.day}일` : "";
}

function saveChanges(update) {
  saved = updateSaved(update);
}

function showPhoto(src) {
  byId("large-photo").src = src;
  photoDialog.showModal();
}

function renderReview(review) {
  const card = reviewTemplate.content.firstElementChild.cloneNode(true);
  const profile = displayProfile(review.author);
  avatar(card.querySelector(".avatar"), profile, "mini");
  card.querySelector(".author").textContent = profile.name;
  card.querySelector(".date").textContent = formatter.format(new Date(review.date));
  const restaurant = card.querySelector(".restaurant");
  const restaurantName = reviewPlaceNames.get(String(review.placeId)) || review.restaurant || review.placeQuery || "";
  restaurant.textContent = restaurantName;
  restaurant.hidden = !restaurantName;
  const detailUrl = review.placeProvider === "google"
    ? googlePlaceUrl(review.placeId, restaurantName)
    : kakaoPlaceUrl(review.placeId);
  if (restaurantName && detailUrl) {
    const placeLink = document.createElement("a");
    placeLink.href = detailUrl;
    placeLink.target = "_blank";
    placeLink.rel = "noopener";
    placeLink.dataset.reviewPlaceId = review.placeId;
    placeLink.dataset.reviewPlaceProvider = review.placeProvider || "kakao";
    updateReviewPlaceLink(placeLink, restaurantName);
    restaurant.replaceChildren(placeLink);
  }
  card.querySelector(".review-body").textContent = [review.title, review.body].filter(Boolean).join("\n\n");

  const gallery = card.querySelector(".photos");
  review.photos.forEach((src, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `후기 사진 ${index + 1} 크게 보기`);
    const image = document.createElement("img");
    image.src = src;
    image.alt = "";
    button.append(image);
    button.addEventListener("click", () => showPhoto(src));
    gallery.append(button);
  });
  gallery.hidden = review.photos.length === 0;

  const replies = [...(initialReplies[review.id] || []), ...(saved.replies[review.id] || [])];
  card.querySelector(".comment-count").textContent = replies.length;
  const replyList = card.querySelector(".replies");
  for (const text of replies) {
    const row = document.createElement("p");
    const name = document.createElement("strong");
    const message = document.createElement("span");
    name.textContent = "운영진";
    message.className = "reply-text";
    message.textContent = text;
    row.append(name, message);
    replyList.append(row);
  }

  const replyForm = card.querySelector(".reply");
  replyForm.hidden = activeAccount !== "crew";
  replyForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const field = replyForm.querySelector("textarea");
    const error = replyForm.querySelector(".error");
    const message = field.value.trim();
    if (!message) {
      error.textContent = "댓글 내용을 입력해 주세요.";
      return;
    }
    try {
      saveChanges((state) => ({
        ...state,
        replies: { ...state.replies, [review.id]: [...(state.replies[review.id] || []), message] },
      }));
    } catch {
      error.textContent = "브라우저에 댓글을 저장하지 못했습니다.";
      return;
    }
    render();
    announce.textContent = "운영진 댓글을 등록했습니다.";
  });
  return card;
}

function render() {
  const signedIn = Boolean(activeAccount);
  const staff = activeAccount === "crew";
  const canWrite = signedIn && !staff;
  byId("login-label").hidden = signedIn;
  headerAvatar.hidden = !signedIn;
  accountTrigger.classList.toggle("signed-in", signedIn);
  byId("profile-sidebar").hidden = !signedIn;
  byId("workspace").classList.toggle("guest", !signedIn);
  if (signedIn) {
    const profile = displayProfile(activeAccount);
    avatar(headerAvatar, profile);
    accountTrigger.setAttribute("aria-label", profile.name + " 프로필 열기");
    byId("profile-name").textContent = profile.name;
    byId("profile-role").textContent = staff ? "운영진 보기" : "참가자 보기";
    renderBirthday(byId("profile-birthday"), profile.birthday);
    avatar(byId("profile-avatar"), profile);
  } else {
    accountTrigger.setAttribute("aria-label", "로그인");
    headerAvatar.replaceChildren();
  }
  byId("edit-profile").hidden = !canWrite;
  const showAll = !canWrite || reviewView === "all";
  byId("reviews-title").textContent = staff ? "참가자 후기" : showAll ? "전체 후기" : "내 후기";
  byId("new-review").hidden = !canWrite;
  byId("review-view").hidden = !canWrite;
  reviewViewButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === reviewView)));

  const reviews = [...saved.posts, ...catalog].filter((review) => showAll || review.author === activeAccount);
  byId("review-count").textContent = `후기 ${reviews.length}개`;
  byId("empty").hidden = reviews.length > 0;
  reviewList.replaceChildren(...reviews.map(renderReview));
}

function updateProfilePreview() {
  const profile = displayProfile(activeAccount);
  const name = profileNameInput.value.trim() || profile.name;
  avatar(profilePreview, { ...profile, initial: Array.from(name)[0], photo: profilePreviewUrl || profile.photo }, "profile-preview");
}

function clearProfilePreview() {
  if (profilePreviewUrl) URL.revokeObjectURL(profilePreviewUrl);
  profilePreviewUrl = "";
}

byId("edit-profile").addEventListener("click", () => {
  profileForm.reset();
  profileNameInput.value = displayProfile(activeAccount).name;
  profileError.textContent = "";
  updateProfilePreview();
  profileDialog.showModal();
  profileNameInput.focus();
});
profileNameInput.addEventListener("input", updateProfilePreview);
profilePictureInput.addEventListener("change", () => {
  clearProfilePreview();
  profileError.textContent = "";
  const file = profilePictureInput.files[0];
  if (file && !isSupportedPhoto(file)) {
    profileError.textContent = "15MB 이하의 JPG, PNG, WebP 사진을 선택해 주세요.";
    profilePictureInput.value = "";
  } else if (file) {
    profilePreviewUrl = URL.createObjectURL(file);
  }
  updateProfilePreview();
});
profileDialog.addEventListener("close", clearProfilePreview);
profileDialog.addEventListener("cancel", (event) => {
  if (profileForm.querySelector("[type=submit]").disabled) event.preventDefault();
});
profileForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  profileError.textContent = "";
  const name = profileNameInput.value.trim();
  if (!name) {
    profileError.textContent = "이름을 입력해 주세요.";
    return;
  }
  const file = profilePictureInput.files[0];
  const owner = activeAccount;
  let photo = displayProfile(owner).photo;
  const submit = profileForm.querySelector("[type=submit]");
  const close = profileForm.querySelector("[data-close]");
  submit.disabled = true;
  close.disabled = true;
  try {
    if (file) photo = await makePhoto(file, 320);
  } catch {
    profileError.textContent = "사진을 읽지 못했습니다. 다른 사진으로 다시 시도해 주세요.";
    return;
  } finally {
    submit.disabled = false;
    close.disabled = false;
  }
  try {
    const group = Object.hasOwn(people, owner) ? "profiles" : "members";
    saveChanges((state) => ({
      ...state,
      [group]: { ...state[group], [owner]: { ...state[group]?.[owner], name, photo } },
    }));
  } catch {
    profileError.textContent = "브라우저에 프로필을 저장하지 못했습니다.";
    return;
  }
  profileDialog.close();
  render();
  announce.textContent = "프로필을 저장했습니다.";
});

restaurantInput.addEventListener("input", scheduleRestaurantSearch);
restaurantInput.addEventListener("compositionend", scheduleRestaurantSearch);
restaurantInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  searchRestaurants();
});
restaurantSearchButton.addEventListener("click", searchRestaurants);
reviewDialog.addEventListener("close", () => {
  selectedReviewPlace = null;
  clearRestaurantResults();
});
byId("new-review").addEventListener("click", () => {
  reviewForm.reset();
  selectedReviewPlace = null;
  clearRestaurantResults();
  byId("review-error").textContent = "";
  reviewDialog.showModal();
  restaurantInput.focus();
});
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => byId(button.dataset.close).close());
});
function openAccountDialog() {
  saved = readSaved();
  const signedIn = Boolean(activeAccount);
  byId("account-title").textContent = signedIn ? "내 프로필" : "로그인";
  byId("account-login-view").hidden = signedIn;
  byId("account-profile-view").hidden = !signedIn;
  if (signedIn) {
    const profile = displayProfile(activeAccount);
    avatar(byId("account-profile-avatar"), profile);
    byId("account-profile-name").textContent = profile.name;
    renderBirthday(byId("account-profile-birthday"), profile.birthday);
  } else {
    renderLoginOptions();
  }
  accountDialog.showModal();
}

function renderLoginOptions() {
  const accounts = [...Object.keys(saved.members || {}), ...Object.keys(people)];
  accountList.replaceChildren(...accounts.map((account) => {
    const option = accountOptionTemplate.content.firstElementChild.cloneNode(true);
    const profile = displayProfile(account);
    avatar(option.querySelector(".avatar"), profile, "mini");
    option.querySelector(".account-name").textContent = profile.name;
    option.addEventListener("click", () => selectAccount(account));
    return option;
  }));
}

function selectAccount(account) {
  activeAccount = account;
  reviewView = "mine";
  storeSignIn(account);
  accountDialog.close();
  render();
  accountTrigger.focus();
}

accountTrigger.addEventListener("click", openAccountDialog);
signOut.addEventListener("click", () => selectAccount(null));
reviewViewButtons.forEach((button) => button.addEventListener("click", () => {
  reviewView = button.dataset.view;
  render();
}));
reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const error = byId("review-error");
  const restaurant = restaurantInput.value.trim();
  const selected = selectedReviewPlace;
  const body = byId("review-body").value.trim();
  const files = [...photoInput.files];
  error.textContent = "";
  if (!restaurant || !body) {
    error.textContent = "음식점 이름과 후기를 입력해 주세요.";
    return;
  }
  if (files.length > 3 || files.some((file) => !isSupportedPhoto(file))) {
    error.textContent = "JPG, PNG, WebP 사진을 3장까지 선택해 주세요. 사진 한 장은 최대 15MB입니다.";
    return;
  }

  const button = reviewForm.querySelector("[type=submit]");
  const closeButton = reviewForm.querySelector("[data-close]");
  const author = activeAccount;
  button.disabled = true;
  closeButton.disabled = true;
  let photos;
  try {
    photos = await Promise.all(files.map((file) => makePhoto(file)));
  } catch {
    error.textContent = "사진을 읽지 못했습니다. 다른 사진으로 다시 시도해 주세요.";
  } finally {
    button.disabled = false;
    closeButton.disabled = false;
  }
  if (!photos) return;
  const review = { id: crypto.randomUUID(), author, date: new Date().toISOString(), body, photos };
  if (selected) {
    review.placeId = selected.place.id;
    review.placeQuery = selected.query;
    review.placeProvider = selected.place.provider;
  } else {
    review.restaurant = restaurant;
  }
  try {
    saveChanges((state) => ({ ...state, posts: [review, ...state.posts] }));
  } catch {
    error.textContent = "브라우저에 저장할 수 없습니다. 사진을 줄여 다시 시도해 주세요.";
    return;
  }
  reviewDialog.close();
  if (selected) {
    showReviewPlaceName(selected.place);
    document.dispatchEvent(new CustomEvent("review-place-posted", { detail: selected.place }));
  }
  render();
  announce.textContent = "후기를 올렸습니다.";
});
reviewDialog.addEventListener("cancel", (event) => {
  if (reviewForm.querySelector("[type=submit]").disabled) event.preventDefault();
});

render();

const pageUrl = new URL(window.location.href);
if (pageUrl.searchParams.get("login") === "1") {
  pageUrl.searchParams.delete("login");
  history.replaceState(null, "", pageUrl);
  openAccountDialog();
}
