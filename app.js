const presetReviewCategories = new Map([
  ["chicken", "치킨"],
  ["japanese", "일식"],
  ["korean-table", "한정식"],
  ["korean", "한식"],
  ["chinese", "중식"],
  ["western", "양식"],
  ["street-food", "분식"],
  ["barbecue", "고기구이"],
  ["cafe", "카페·디저트"],
  ["pub", "주점"],
  ["other", "기타"],
]);
const noReviewCategory = "미분류";
const defaultReviewCategory = "일식";
const registerCategoryOption = "카테고리 등록";
const maxReviewPhotos = 10;
const baseProfileTemperatureTenths = 365;
const heartsPerStoredTemperatureLevel = 5;
const profileTemperatureBands = [
  { upperBound: 400, heartsPerStep: 5 },
  { upperBound: 500, heartsPerStep: 10 },
];

let saved = sharedState;
let activeAccount = null;
let managerAccount = null;
let accountAccessAvailable = false;
let profileDetailsPending = false;
let initialContentShown = false;
let lastContentRead = 0;
let contentRefreshPending = false;
let resolveFirstContent;
const firstContentReady = new Promise((resolve) => { resolveFirstContent = resolve; });

function applySharedAccount() {
  managerAccount = sharedAdmin ? sharedAccount : null;
  activeAccount = hasAccount(sharedAccount) ? sharedAccount : null;
}

const accountAccessReady = browserAccessReady.then(async (allowed) => {
  if (!allowed && !isManagementPage) return false;
  const showEarly = !isManagementPage && !isAuthorPage && !isMyCommentsPage && !isNotificationsPage && !isPopularPage;
  saved = await refreshSharedState(showEarly ? (state, account) => {
    saved = state;
    activeAccount = hasAccount(account, state) ? account : null;
    accountAccessAvailable = allowed;
    profileDetailsPending = true;
    initialContentShown = true;
    render();
    resolveFirstContent();
  } : undefined, allowed && !browserPassRestored ? firstContentRequest : undefined);
  lastContentRead = Date.now();
  applySharedAccount();
  accountAccessAvailable = allowed;
  return true;
}).catch(() => false);

const pageUrl = new URL(window.location.href);
const isManagementPage = pageUrl.searchParams.get("manage") === "1";
const reviewPageId = pageUrl.searchParams.get("review");
const isReviewPage = !isManagementPage && reviewPageId !== null;
const reviewAuthorId = pageUrl.searchParams.get("author");
const isAuthorPage = !isManagementPage && !isReviewPage && reviewAuthorId !== null;
const standaloneTab = !isManagementPage && !isReviewPage && !isAuthorPage ? pageUrl.searchParams.get("tab") : null;
let isCommunityPage = standaloneTab === "community";
const isMyCommentsPage = standaloneTab === "my-comments";
const isNotificationsPage = standaloneTab === "notifications";
const isPopularPage = standaloneTab === "popular";
const isMainTabPage = !isManagementPage && !isReviewPage && !isAuthorPage && !isMyCommentsPage && !isNotificationsPage && !isPopularPage;
const firstContentRequest = feedStartupRequest.then((startup) => {
  if (!Array.isArray(startup?.items) || !Array.isArray(startup.profiles)) return null;
  // Larger feeds use the full paged read before review editing becomes available.
  if (startup.items.length > 100 || startup.profiles.length > 100) return null;
  return { accessToken: startup.accessToken, content: buildSharedContent(startup.items, startup.profiles, startup.account) };
});
let reviewView = pageUrl.searchParams.get("view") === "mine" ? "mine" : "all";
let reviewLoginRequest = null;
const mapReviewSignupKey = "godeungeo-live-map-review-signup";
const replyTargets = new Map();

const byId = (id) => document.getElementById(id);
const popularLink = byId("popular-link");
popularLink.hidden = isManagementPage;
const accountTrigger = byId("account-trigger");
const myNavButton = byId("bottom-my");
const accountDialog = byId("account-dialog");
const accountProfile = byId("account-profile-view");
const authorProfile = byId("author-profile");
const accountError = byId("account-error");
const returningMember = byId("returning-member");
const memberLoginForm = byId("account-returning-members");
const memberLoginName = byId("member-login-name");
const memberLoginMonth = byId("member-login-month");
const memberLoginDay = byId("member-login-day");
const memberLoginError = byId("member-login-error");
const updateMemberLoginDays = setupBirthdaySelectors(memberLoginMonth, memberLoginDay);
const signOut = byId("sign-out");
const reviewViewButtons = [...document.querySelectorAll("[data-view]")];
const reviewList = byId("review-list");
const reviewTemplate = byId("review-template");
const reviewDiscussionTemplate = byId("review-discussion-template");
const commentTemplate = byId("comment-template");
const reviewDialog = byId("review-dialog");
const photoDialog = byId("photo-dialog");
const likesDialog = byId("likes-dialog");
const likesSearch = byId("likes-search");
const likesList = byId("likes-list");
const photoGalleryTemplate = byId("photo-gallery-template");
const deleteDialog = byId("delete-dialog");
const commentEditDialog = byId("review-comment-edit-dialog");
const commentEditForm = byId("review-comment-edit-form");
const commentEditField = byId("review-comment-edit-text");
const commentEditError = byId("review-comment-edit-error");
const commentEditSubmit = commentEditForm.querySelector("[type=submit]");
const commentEditCancel = commentEditForm.querySelector("[data-close]");
const reviewForm = byId("review-form");
const reviewBodyInput = byId("review-body");
const reviewCategoryInput = byId("review-category");
const categoryDialog = byId("category-dialog");
const categoryRegisterForm = byId("category-register-form");
const categoryRegisterName = byId("new-category-name");
const categoryRegisterError = byId("category-register-error");
const reviewSubmit = reviewForm.querySelector("[type=submit]");
const reviewClose = reviewForm.querySelector("[data-close]");
const ratingOptions = byId("review-rating-options");
const ratingStars = byId("review-rating-stars");
const ratingValue = byId("review-rating-value");
const clearRating = byId("review-rating-clear");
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
const profilePhotoCount = byId("profile-photo-count");
const profilePreview = byId("profile-preview");
const profileError = byId("profile-error");
const photoInput = byId("review-images");
const reviewPhotos = createPhotoAttachments(reviewForm, maxReviewPhotos);
const announce = byId("announcement");
const formatter = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });
let profilePreviewUrl = "";
let restaurantSearchTimer;
let restaurantSearchVersion = 0;
let selectedReviewPlace = null;
let selectedReviewCategory = noReviewCategory;
let editingReview = null;
const reviewPlaceNames = new Map();
let pendingDeletion = null;
let pendingCommentEdit = null;
let likesTarget = null;

function kakaoPlaceUrl(placeId) {
  return /^\d+$/.test(placeId) ? "https://place.map.kakao.com/" + placeId : "";
}

function getReviewMapPlaces(provider = "kakao") {
  const places = new Map();
  for (const review of saved.posts) {
    if ((review.placeProvider || "kakao") !== provider || !review.placeId || !review.placeQuery) continue;
    const id = String(review.placeId);
    if (!places.has(id)) places.set(id, { id, query: review.placeQuery, reviews: [] });
    places.get(id).reviews.push(review);
  }
  return places;
}

function reviewPageUrl(id) {
  return `./?review=${encodeURIComponent(id)}`;
}

function reviewCommentAnchor(reviewId, commentId) {
  return `comment-${reviewId}-${commentId}`;
}

function reviewCommentUrl(reviewId, commentId) {
  return `${reviewPageUrl(reviewId)}#${encodeURIComponent(reviewCommentAnchor(reviewId, commentId))}`;
}

function reviewRestaurantName(review) {
  return reviewPlaceNames.get(String(review.placeId)) || review.restaurant || review.placeQuery || "음식점 후기";
}

function reviewAuthorUrl(id) {
  return `./?author=${encodeURIComponent(id)}`;
}

function isReviewRating(value) {
  return typeof value === "number" && value >= .5 && value <= 5 && Number.isInteger(value * 2);
}

function normalizeReviewCategory(name) {
  return typeof name === "string" ? name.normalize("NFKC").trim().replace(/\s+/g, " ") : "";
}

function reviewCategoryKey(name) {
  return name.toLocaleLowerCase("ko-KR");
}

function reviewCategoryName(review) {
  return normalizeReviewCategory(review.categoryName || presetReviewCategories.get(review.category)) || noReviewCategory;
}

function reservedReviewCategory(name) {
  return name === "전체" || name === registerCategoryOption;
}

function rankedReviewCategories(state = saved) {
  const categories = new Map();
  function add(name) {
    const key = reviewCategoryKey(name);
    if (!key || name === noReviewCategory || reservedReviewCategory(name)) return;
    if (!categories.has(key)) categories.set(key, { key, name, count: 0 });
  }
  add(defaultReviewCategory);
  for (const name of state.registeredReviewCategories || []) add(normalizeReviewCategory(name));
  for (const review of state.posts) {
    const category = categories.get(reviewCategoryKey(reviewCategoryName(review)));
    if (category) category.count++;
  }
  return [...categories.values()].sort((left, right) => right.count - left.count);
}

function rememberReviewCategory(state, name) {
  if (!name || name === noReviewCategory) return { state, name: undefined };
  const existing = rankedReviewCategories(state).find(({ key }) => key === reviewCategoryKey(name));
  if (existing) return { state, name: existing.name };
  const registeredReviewCategories = [...(state.registeredReviewCategories || []), name];
  return { state: { ...state, registeredReviewCategories }, name };
}

function showReviewCategoryOptions(category) {
  const categories = [noReviewCategory, ...rankedReviewCategories(saved).map(({ name }) => name)];
  if (!categories.includes(category)) categories.push(category);
  categories.push(registerCategoryOption);
  reviewCategoryInput.replaceChildren(...categories.map((name) => new Option(name, name)));
  reviewCategoryInput.value = category;
  selectedReviewCategory = category;
}

reviewCategoryInput.addEventListener("change", () => {
  if (reviewCategoryInput.value !== registerCategoryOption) {
    selectedReviewCategory = reviewCategoryInput.value;
    return;
  }
  reviewCategoryInput.value = selectedReviewCategory;
  categoryRegisterForm.reset();
  categoryRegisterError.textContent = "";
  categoryDialog.showModal();
});

categoryRegisterForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = normalizeReviewCategory(categoryRegisterName.value);
  if (!name || reservedReviewCategory(name)) {
    categoryRegisterError.textContent = "사용할 카테고리 이름을 입력해 주세요.";
    categoryRegisterName.focus();
    return;
  }
  let registered;
  try {
    await saveChanges((state) => {
      registered = rememberReviewCategory(state, name);
      return registered.state;
    });
  } catch {
    categoryRegisterError.textContent = "카테고리를 저장하지 못했어요. 다시 시도해 주세요.";
    return;
  }
  categoryDialog.close();
  showReviewCategoryOptions(registered.name || noReviewCategory);
});

function updateRatingPicker() {
  const rating = Number(ratingOptions.querySelector(":checked")?.value ?? 0);
  ratingStars.style.setProperty("--rating", rating);
  ratingValue.textContent = rating ? `${rating} / 5` : "0.5점 단위";
  clearRating.hidden = !rating;
}

for (let rating = .5; rating <= 5; rating += .5) {
  const label = document.createElement("label");
  const option = document.createElement("input");
  option.type = "radio";
  option.name = "rating";
  option.value = rating;
  option.setAttribute("aria-label", `${rating}점`);
  label.title = `${rating}점`;
  label.append(option);
  ratingOptions.append(label);
}
ratingOptions.addEventListener("change", updateRatingPicker);
clearRating.addEventListener("click", () => {
  const option = ratingOptions.querySelector(":checked");
  option.focus();
  option.checked = false;
  updateRatingPicker();
});

function showReviewPlaceName(place) {
  const id = String(place.id);
  reviewPlaceNames.set(id, place.place_name);
  for (const link of reviewList.querySelectorAll("[data-review-place-id]")) {
    if (link.dataset.reviewPlaceId === id) updateReviewPlaceLink(link, place.place_name);
  }
}

function updateReviewPlaceLink(link, name) {
  link.textContent = name;
  if (link.classList.contains("review-page-link")) {
    link.setAttribute("aria-label", name + " 후기 보기");
    return;
  }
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

function setGoogleReviewPlace(id, location, query, showPreview = false) {
  selectedReviewPlace = {
    query,
    place: { id, location, place_name: query, provider: "google" },
  };
  clearRestaurantResults();
  restaurantSearchStatus.textContent = editingReview
    ? "저장하면 선택한 가게가 지도에 표시돼요."
    : "후기를 올리면 지도에 표시돼요.";
  const fields = showPreview ? ["name", "address", "media", "rating", "attribution"] : ["name", "attribution"];
  restaurantSelection.append(googlePlaceDetails(id, fields));
  restaurantSelection.hidden = false;
  if (showPreview) {
    restaurantDetailLink.href = googlePlaceUrl(id, query);
    restaurantDetailLink.hidden = false;
  } else {
    loadGoogleMaps().then((maps) => maps.importLibrary("places")).catch(() => {});
  }
}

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
        ? "가게를 선택하면 후기가 지도에 표시돼요."
        : "검색 결과가 없어요. 음식점 이름을 직접 입력해 후기를 남길 수 있어요.";
    });
    search.addEventListener("gmp-error", () => {
      if (version === restaurantSearchVersion) restaurantSearchStatus.textContent = unavailable;
    });
    search.addEventListener("gmp-select", ({ place }) => {
      if (version !== restaurantSearchVersion || !place?.id) return;
      setGoogleReviewPlace(place.id, place.location, query, true);
      restaurantInput.focus();
    });
    search.setAttribute("orientation", "horizontal");
    restaurantResults.append(search);
    restaurantResults.hidden = false;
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

function isPendingMember(profile) {
  return profile.approval === "pending";
}

function hasAccount(account, state = saved) {
  return Object.hasOwn(state.members || {}, account) && !isPendingMember(state.members[account]);
}

function displayProfile(id, state = saved) {
  const profile = state.members?.[id] || { name: "참가자" };
  return { ...profile, initial: Array.from(profile.name)[0] };
}

function renderBirthday(element, birthday) {
  element.hidden = !birthday;
  element.textContent = birthday ? `생일 ${birthday.month}월 ${birthday.day}일` : "";
}

function renderProfileSummary(container, account, profile) {
  avatar(container.querySelector(".profile-identity .avatar"), profile);
  container.querySelector(".profile-name").textContent = profile.name;
  renderBirthday(container.querySelector(".profile-birthday"), profile.birthday);
  renderProfileStats(container, saved, account);
}

async function saveChanges(update) {
  saved = await updateSharedContent((state) => preserveTemperatureLevels(state, update(state)));
  renderNotificationActivity(saved);
  if (!authorProfile.hidden) renderProfileStats(authorProfile, saved, reviewAuthorId);
  renderAuthorTemperatures(reviewList, saved);
}

function confirmDeletion(title, description, remove) {
  byId("delete-title").textContent = title;
  byId("delete-description").textContent = description;
  pendingDeletion = remove;
  deleteDialog.showModal();
}

byId("delete-confirm").addEventListener("click", () => {
  const remove = pendingDeletion;
  deleteDialog.close();
  remove?.();
});
deleteDialog.addEventListener("close", () => {
  if (!deleteDialog.open) pendingDeletion = null;
});


function openReviewCommentEditor(reviewId, comment, refresh) {
  if (comment.author !== activeAccount || comment.deleted) return;
  pendingCommentEdit = { reviewId, comment, refresh };
  byId("review-comment-edit-title").textContent = comment.parentId ? "답글 수정" : "댓글 수정";
  commentEditField.value = comment.text;
  commentEditError.textContent = "";
  commentEditDialog.showModal();
  commentEditField.focus();
}

commentEditField.addEventListener("input", () => { commentEditError.textContent = ""; });
commentEditDialog.addEventListener("close", () => {
  if (!commentEditDialog.open) pendingCommentEdit = null;
});
commentEditDialog.addEventListener("cancel", (event) => {
  if (commentEditSubmit.disabled) event.preventDefault();
});
commentEditForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!pendingCommentEdit || commentEditSubmit.disabled) return;
  const { reviewId, comment, refresh } = pendingCommentEdit;
  const text = commentEditField.value.trim();
  if (!text) {
    commentEditError.textContent = "내용을 입력해 주세요.";
    return;
  }

  commentEditError.textContent = "";
  commentEditField.readOnly = commentEditSubmit.disabled = commentEditCancel.disabled = true;
  let stale = false;
  try {
    await saveChanges((state) => {
      const current = savedReviewComments(state, reviewId);
      const target = current.find((entry) => entry.id === comment.id);
      if (!activeAccount || activeAccount !== comment.author || !target || target.author !== activeAccount ||
          target.deleted || !findReview(state, reviewId) || target.text !== comment.text) {
        stale = true;
        throw new Error("Comment changed or unavailable");
      }
      const updated = current.map((entry) => entry === target ? { ...entry, text } : entry);
      return { ...state, comments: { ...state.comments, [reviewId]: updated } };
    });
  } catch (error) {
    commentEditError.textContent = stale || error.code === "40001"
      ? "다른 곳에서 댓글이 변경됐어요. 새로고침한 뒤 다시 시도해 주세요."
      : "수정 내용을 저장하지 못했어요. 다시 시도해 주세요.";
    return;
  } finally {
    commentEditField.readOnly = commentEditSubmit.disabled = commentEditCancel.disabled = false;
  }
  commentEditDialog.close();
  refresh();
  announce.textContent = comment.parentId ? "답글을 수정했어요." : "댓글을 수정했어요.";
});

function withoutEntry(records, id) {
  const remaining = { ...records };
  delete remaining[id];
  return remaining;
}

function findReview(state, reviewId) {
  return state.posts.find((review) => review.id === reviewId);
}

function savedReviewComments(state, reviewId) {
  return (state.comments?.[reviewId] || []).map((comment, index) => ({ ...comment, id: comment.id ?? `saved-${index}` }));
}

function renderDate(element, date) {
  const dateValue = Date.parse(date);
  element.hidden = !Number.isFinite(dateValue);
  if (element.hidden) return;
  element.dateTime = date;
  element.textContent = formatter.format(dateValue);
}

function reviewLikes(state, reviewId, commentId = null) {
  return (commentId ? state.commentLikes?.[reviewId]?.[commentId] : state.likes?.[reviewId]) || [];
}

function countMemberActivity(state, { includeCommunity = false } = {}) {
  const activity = new Map();

  function forAccount(account) {
    if (!activity.has(account)) activity.set(account, { reviews: 0, sentHearts: 0, receivedHearts: 0, comments: 0 });
    return activity.get(account);
  }

  function addHearts(author, likes) {
    const recipient = forAccount(author);
    for (const sender of likes) {
      if (sender === author) continue;
      recipient.receivedHearts++;
      forAccount(sender).sentHearts++;
    }
  }

  for (const review of state.posts) {
    forAccount(review.author).reviews++;
    addHearts(review.author, reviewLikes(state, review.id));
    for (const comment of savedReviewComments(state, review.id)) {
      if (comment.deleted) continue;
      forAccount(comment.author).comments++;
      addHearts(comment.author, reviewLikes(state, review.id, comment.id));
    }
  }
  if (includeCommunity) {
    for (const topic of communityTopics(state)) {
      for (const comment of state.communityComments?.[topic.id] || []) {
        if (comment.deleted) continue;
        forAccount(comment.author).comments++;
        addHearts(comment.author, communityCommentHearts(comment.id));
      }
    }
  }
  return activity;
}

function preserveTemperatureLevels(before, after) {
  if (before.likes === after.likes && before.commentLikes === after.commentLikes) return after;
  const levels = new Map(Object.entries(before.profileTemperatureLevels || {}));
  // Stored levels record the highest heart total in groups of five.
  for (const activity of [countMemberActivity(before), countMemberActivity(after)]) {
    for (const [author, { receivedHearts }] of activity) {
      const level = Math.floor(receivedHearts / heartsPerStoredTemperatureLevel);
      if (level > (levels.get(author) || 0)) levels.set(author, level);
    }
  }
  return { ...after, profileTemperatureLevels: Object.fromEntries(levels) };
}

function profileTemperatureFromHearts(hearts) {
  let tenths = baseProfileTemperatureTenths;
  for (const { upperBound, heartsPerStep } of profileTemperatureBands) {
    const steps = Math.min(upperBound - tenths, Math.floor(hearts / heartsPerStep));
    tenths += steps;
    hearts -= steps * heartsPerStep;
    if (tenths < upperBound) return tenths / 10;
  }
  return (tenths + Math.floor(hearts / 15)) / 10;
}

function renderTemperature(element, state, account, total) {
  const storedLevel = state.profileTemperatureLevels?.[account] || 0;
  const peakHearts = Math.max(total, storedLevel * heartsPerStoredTemperatureLevel);
  const temperature = profileTemperatureFromHearts(peakHearts);
  const degrees = temperature.toFixed(1);
  let band = "green";
  if (temperature > 50) band = "red";
  else if (temperature > 40) band = "orange";
  element.dataset.temperatureBand = band;
  const value = element.querySelector(".profile-temperature-value") || element;
  const formatted = `${degrees}°C`;
  if (value.textContent !== formatted) value.textContent = formatted;
}

function renderProfileStats(container, state, account) {
  const total = countMemberActivity(state).get(account)?.receivedHearts || 0;
  container.querySelector(".profile-heart-count").textContent = `${total.toLocaleString("ko-KR")}개`;
  renderTemperature(container.querySelector(".profile-temperature"), state, account, total);
  const ratings = state.posts.filter((review) => review.author === account && isReviewRating(review.rating));
  const average = ratings.length ? (ratings.reduce((sum, review) => sum + review.rating, 0) / ratings.length).toFixed(1) : null;
  const rating = container.querySelector(".profile-average-rating");
  rating.querySelector(".rating-stars").style.setProperty("--rating", average ?? 0);
  rating.querySelector(".profile-average-score").textContent = average === null ? "평점 없음" : average + " / 5";
}

function renderAuthorTemperatures(container, state) {
  if (profileDetailsPending) return;
  const badges = container.querySelectorAll(".author-temperature[data-author]");
  if (!badges.length) return;
  const activity = countMemberActivity(state);
  for (const badge of badges) {
    const account = badge.dataset.author;
    renderTemperature(badge, state, account, activity.get(account)?.receivedHearts || 0);
    badge.hidden = false;
  }
}

async function deleteReview(review, error) {
  error.textContent = "";
  try {
    await saveChanges((state) => {
      if (!activeAccount || !state.posts.some((post) => post.id === review.id && post.author === activeAccount)) {
        throw new Error("Review unavailable");
      }
      return {
        ...state,
        posts: state.posts.filter((post) => post.id !== review.id),
        comments: withoutEntry(state.comments, review.id),
        likes: withoutEntry(state.likes, review.id),
        commentLikes: withoutEntry(state.commentLikes, review.id),
      };
    });
  } catch {
    error.textContent = "후기를 삭제하지 못했어요. 새로고침 후 다시 시도해 주세요.";
    return;
  }
  window.location.replace("./#reviews-title");
}

function createPhotoGallery(photos, wrapPhoto, preloadCover = false) {
  const gallery = photoGalleryTemplate.content.firstElementChild.cloneNode(true);
  const track = gallery.querySelector(".photo-track");
  const counter = gallery.querySelector(".photo-count");
  const dots = gallery.querySelector(".photo-dots");
  const zoom = wrapPhoto ? null : createPhotoZoom(track);
  const lastIndex = photos.length - 1;
  let currentIndex = 0;

  const images = photos.map((src, index) => {
    const slide = document.createElement("div");
    slide.className = "photo-slide";
    const { frame, image } = createClubPhoto(src, wrapPhoto ? "" : `후기 사진 ${index + 1}`, preloadCover && index === 0);
    slide.append(wrapPhoto ? wrapPhoto(frame, index) : frame);
    track.append(slide);
    return image;
  });

  if (zoom) {
    counter.className = "sr-only";
    if (lastIndex > 0) {
      dots.hidden = false;
      photos.forEach((_, index) => {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.setAttribute("aria-label", `사진 ${index + 1} 보기`);
        dot.addEventListener("click", () => goTo(index));
        dots.append(dot);
      });
    }
  }

  function showPosition(index) {
    currentIndex = index;
    counter.textContent = `${index + 1} / ${photos.length}`;
    zoom?.setImage(images[index]);
    for (const [position, dot] of [...dots.children].entries()) {
      dot.setAttribute("aria-current", String(position === index));
    }
  }

  function goTo(index) {
    const target = Math.max(0, Math.min(index, lastIndex));
    track.scrollLeft = target * track.clientWidth;
    if (target !== currentIndex) showPosition(target);
  }

  function moveBy(step) {
    goTo(currentIndex + step);
  }

  showPosition(0);
  if (zoom || lastIndex > 0) bindPhotoGestures(track, moveBy, zoom);
  if (lastIndex > 0) {
    track.tabIndex = 0;
    track.setAttribute("aria-label", "좌우 방향키로 사진 넘기기");
    gallery.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      moveBy(event.key === "ArrowLeft" ? -1 : 1);
    });
    track.addEventListener("scroll", () => {
      if (!track.clientWidth) return;
      const index = Math.max(0, Math.min(Math.round(track.scrollLeft / track.clientWidth), lastIndex));
      if (index !== currentIndex) showPosition(index);
    }, { passive: true });
  }
  return { gallery, goTo };
}

function createPhotoZoom(track) {
  const button = byId("photo-zoom");
  let image;
  let scale = 1;
  let x = 0;
  let y = 0;

  function transform(factor, anchor, dx = 0, dy = 0) {
    const width = track.clientWidth;
    const height = track.clientHeight;
    const bounds = track.getBoundingClientRect();
    const nextScale = Math.max(1, Math.min(scale * factor, 4));
    const ratio = nextScale / scale;
    const anchorX = anchor ? anchor.clientX - bounds.left - width / 2 : 0;
    const anchorY = anchor ? anchor.clientY - bounds.top - height / 2 : 0;
    const maxX = Math.max(0, (image.offsetWidth * nextScale - width) / 2);
    const maxY = Math.max(0, (image.offsetHeight * nextScale - height) / 2);
    x = Math.max(-maxX, Math.min(maxX, x * ratio + anchorX * (1 - ratio) + dx));
    y = Math.max(-maxY, Math.min(maxY, y * ratio + anchorY * (1 - ratio) + dy));
    scale = nextScale;
    image.style.transform = scale > 1 ? `translate(${x}px, ${y}px) scale(${scale})` : "";
    track.toggleAttribute("data-zoomed", scale > 1);
    button.textContent = scale > 1 ? "−" : "+";
    button.setAttribute("aria-label", scale > 1 ? "사진 확대 초기화" : "사진 확대");
  }

  function toggle(point) {
    transform(scale > 1 ? 1 / scale : 2.5, point);
  }

  button.onclick = () => toggle();
  return {
    get active() { return scale > 1; },
    setImage(nextImage) {
      if (image) image.style.transform = "";
      image = nextImage;
      transform(1 / scale);
    },
    toggle,
    transform,
  };
}

function bindPhotoGestures(track, moveBy, zoom) {
  const pointers = new Map();
  let start;
  let dragged = false;
  let pinched = false;
  let lastTap;

  track.addEventListener("pointerdown", (event) => {
    if (!zoom && event.pointerType !== "mouse") {
      dragged = false;
      return;
    }
    if (event.button !== 0) return;
    if (pointers.size >= (zoom ? 2 : 1)) return;
    if (!pointers.size) {
      start = event;
      dragged = false;
      pinched = false;
    } else {
      pinched = true;
      lastTap = null;
    }
    pointers.set(event.pointerId, event);
    if (zoom) track.setPointerCapture(event.pointerId);
  });

  track.addEventListener("pointermove", (event) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    pointers.set(event.pointerId, event);
    const dx = event.clientX - previous.clientX;
    const dy = event.clientY - previous.clientY;
    if (!dragged && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) > 8) {
      dragged = true;
      if (!zoom) track.setPointerCapture(event.pointerId);
    }
    if (!zoom) return;
    const other = [...pointers.values()].find((point) => point.pointerId !== event.pointerId);
    if (other) {
      const before = Math.hypot(previous.clientX - other.clientX, previous.clientY - other.clientY);
      const after = Math.hypot(event.clientX - other.clientX, event.clientY - other.clientY);
      if (before > 0 && after > 0) {
        zoom.transform(after / before, {
          clientX: (previous.clientX + other.clientX) / 2,
          clientY: (previous.clientY + other.clientY) / 2,
        }, dx / 2, dy / 2);
      }
    } else if (zoom.active && (dragged || pinched)) {
      zoom.transform(1, null, dx, dy);
    }
  });

  track.addEventListener("pointerup", (event) => {
    if (!pointers.delete(event.pointerId) || pointers.size || pinched) return;
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (dragged) {
      lastTap = null;
      if (!zoom?.active && Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) moveBy(dx < 0 ? 1 : -1);
    } else if (zoom) {
      if (lastTap && event.timeStamp - lastTap.timeStamp <= 350 &&
          Math.hypot(event.clientX - lastTap.clientX, event.clientY - lastTap.clientY) <= 32) {
        zoom.toggle(event);
        lastTap = null;
      } else {
        lastTap = event;
      }
    }
  });

  track.addEventListener("pointercancel", (event) => pointers.delete(event.pointerId));
  if (!zoom) {
    track.addEventListener("pointerleave", (event) => {
      if (!track.hasPointerCapture(event.pointerId)) pointers.delete(event.pointerId);
    });
    track.addEventListener("click", (event) => {
      if (dragged && event.detail && event.pointerType !== "touch") {
        event.preventDefault();
        event.stopPropagation();
      }
    }, { capture: true });
  }
}

function showPhoto(photos, index, label = "후기 사진") {
  const { gallery, goTo } = createPhotoGallery(photos);
  byId("photo-title").textContent = label;
  gallery.setAttribute("aria-label", label + " 모음");
  byId("large-photos").replaceChildren(gallery);
  photoDialog.showModal();
  goTo(index);
  gallery.querySelector(".photo-track[tabindex]")?.focus({ preventScroll: true });
}

photoDialog.addEventListener("close", () => {
  if (photoDialog.open) return;
  byId("large-photos").replaceChildren();
  byId("photo-zoom").onclick = null;
});

function filterLikedProfiles() {
  const query = likesSearch.value.normalize("NFKC").trim().toLocaleLowerCase("ko-KR");
  let matches = 0;
  for (const row of likesList.children) {
    row.hidden = !row.dataset.name.includes(query);
    if (!row.hidden) matches++;
  }
  const empty = byId("likes-empty");
  empty.hidden = matches > 0;
  empty.textContent = likesList.childElementCount ? "검색 결과가 없어요." : "아직 좋아요를 누른 사람이 없어요.";
}

function renderLikedProfiles(state) {
  if (!likesTarget) return;
  const likes = likesTarget.source === "community" ? communityCommentHearts(likesTarget.commentId)
    : reviewLikes(state, likesTarget.reviewId, likesTarget.commentId);
  const ids = likes.slice().reverse();
  likesList.replaceChildren(...ids.map((id) => {
    const profile = displayProfile(id, state);
    const row = document.createElement("li");
    row.dataset.name = profile.name.normalize("NFKC").toLocaleLowerCase("ko-KR");
    const profileLink = document.createElement("a");
    profileLink.className = "liked-profile";
    if (hasAccount(id, state)) profileLink.href = reviewAuthorUrl(id);
    const picture = document.createElement("span");
    picture.setAttribute("aria-hidden", "true");
    avatar(picture, profile);
    const name = document.createElement("strong");
    name.textContent = profile.name;
    profileLink.append(picture, name);
    row.append(profileLink);
    return row;
  }));
  filterLikedProfiles();
}

function openLikedProfiles(target) {
  likesTarget = target;
  likesSearch.value = "";
  renderLikedProfiles(saved);
  likesDialog.showModal();
}

likesSearch.addEventListener("input", filterLikedProfiles);
likesDialog.addEventListener("close", () => {
  if (!likesDialog.open) likesTarget = null;
});

function renderReviewHeart(control, state) {
  const { reviewId, commentId } = control.dataset;
  const likes = reviewLikes(state, reviewId, commentId);
  const count = control.querySelector(".like-count");
  const number = likes.length.toLocaleString("ko-KR");
  count.textContent = number;
  count.setAttribute("aria-label", `${commentId ? "댓글" : "후기"} 좋아요를 누른 사람 ${number}명 보기`);
  control.querySelector("[aria-pressed]").setAttribute("aria-pressed", String(likes.includes(activeAccount)));
}

function bindReviewHeart(control, reviewId, error, commentId = null) {
  control.dataset.reviewId = reviewId;
  if (commentId) control.dataset.commentId = commentId;
  const button = control.querySelector("[aria-pressed]");
  button.id = commentId ? `comment-heart-${reviewId}-${commentId}` : `review-heart-${reviewId}`;
  control.querySelector(".like-count").addEventListener("click", () => {
    renderReviewHeart(control, saved);
    openLikedProfiles({ reviewId, commentId });
  });

  button.addEventListener("click", async () => {
    const account = activeAccount;
    if (!account) {
      openAccountDialog({ reviewId, target: `#${CSS.escape(button.id)}` });
      return;
    }
    error.textContent = "";
    try {
      await saveChanges((state) => {
        const review = findReview(state, reviewId);
        if (!review ||
          (commentId && !savedReviewComments(state, reviewId).some((comment) => comment.id === commentId && !comment.deleted))) {
          throw new Error("Reaction target unavailable");
        }
        const previous = reviewLikes(state, reviewId, commentId);
        const removed = previous.includes(account);
        const next = removed ? previous.filter((id) => id !== account) : [...previous, account];
        if (commentId) {
          const reviewLikes = { ...state.commentLikes?.[reviewId], [commentId]: next };
          return { ...state, commentLikes: { ...state.commentLikes, [reviewId]: reviewLikes } };
        }
        return { ...state, likes: { ...state.likes, [reviewId]: next } };
      });
    } catch {
      error.textContent = "하트를 저장하지 못했어요. 다시 시도해 주세요.";
      return;
    }
    renderReviewHeart(control, saved);
  });
  renderReviewHeart(control, saved);
}

function countReviewComments(comments = []) {
  let count = 0;
  for (const comment of comments) {
    if (!comment.deleted) count++;
  }
  return count;
}

function setupReviewDiscussion(card, reviewId) {
  const commentButton = card.querySelector(".comment-open");
  const commentCount = card.querySelector(".comment-count");
  const commentPanel = card.querySelector(".discussion");
  const commentEmpty = commentPanel.querySelector(".review-comments-empty");
  const commentList = card.querySelector(".comment-list");
  const commentForm = card.querySelector(".comment-form");
  const commentField = commentForm.querySelector("textarea");
  const commentPost = commentForm.querySelector(".comment-post");
  const commentError = commentForm.querySelector(".comment-error");
  const replyContext = commentForm.querySelector(".reply-context");
  const replyContextName = commentForm.querySelector(".reply-context-name");
  const error = card.querySelector(".review-action-error");
  let commentsById = new Map();

  commentForm.id = `comment-form-${reviewId}`;
  commentButton.setAttribute("aria-controls", commentForm.id);
  if (activeAccount) avatar(commentForm.querySelector(".comment-avatar"), displayProfile(activeAccount), "mini");

  async function removeComment(comment, isReply) {
    error.textContent = "";
    try {
      await saveChanges((state) => {
        const current = savedReviewComments(state, reviewId);
        const target = current.find((entry) => entry.id === comment.id);
        if (!activeAccount || !target || target.deleted || target.author !== activeAccount || !findReview(state, reviewId)) {
          throw new Error("Comment unavailable");
        }
        const parents = new Set(current.filter((entry) => !entry.deleted && entry.id !== target.id).map((entry) => entry.parentId));
        const remaining = current
          .map((entry) => entry.id === target.id ? { id: entry.id, deleted: true } : entry)
          .filter((entry) => !entry.deleted || parents.has(entry.id));
        return {
          ...state,
          comments: { ...state.comments, [reviewId]: remaining },
          commentLikes: { ...state.commentLikes, [reviewId]: withoutEntry(state.commentLikes?.[reviewId], target.id) },
        };
      });
    } catch {
      error.textContent = "댓글을 삭제하지 못했어요. 새로고침 후 다시 시도해 주세요.";
      return;
    }
    if (replyTargets.get(reviewId) === comment.id) replyTargets.delete(reviewId);
    renderComments();
    updateCommentPanel();
    commentButton.focus();
    announce.textContent = isReply ? "답글을 삭제했어요." : "댓글을 삭제했어요.";
  }

  function renderComment(comment, hasReplies) {
    const row = commentTemplate.content.firstElementChild.cloneNode(true);
    const text = row.querySelector(".comment-text");
    row.dataset.commentId = comment.id;
    row.id = reviewCommentAnchor(reviewId, comment.id);
    if (comment.deleted) {
      row.classList.add("comment-deleted");
      row.querySelector(".comment-profile-link").hidden = true;
      row.querySelector(".comment-controls").hidden = true;
      row.querySelector(".heart-control").hidden = true;
      text.textContent = "삭제된 댓글입니다.";
      return row;
    }
    avatar(row.querySelector(".avatar"), displayProfile(comment.author), "mini");
    row.querySelector(".comment-author").textContent = displayProfile(comment.author).name;
    row.querySelector(".comment-profile-link").href = reviewAuthorUrl(comment.author);
    row.querySelector(".author-temperature").dataset.author = comment.author;
    text.textContent = comment.text;
    const replyTo = commentsById.get(comment.replyToId || comment.parentId);
    if (replyTo && !replyTo.deleted) {
      const mention = row.querySelector(".comment-mention");
      mention.textContent = `@${displayProfile(replyTo.author).name} `;
      mention.href = reviewAuthorUrl(replyTo.author);
      mention.hidden = false;
    }
    row.querySelector(".comment-reply").addEventListener("click", () => openComposer(comment.id));
    bindReviewHeart(row.querySelector(".heart-control"), reviewId, error, comment.id);
    if (activeAccount && activeAccount === comment.author) {
      const edit = row.querySelector(".comment-edit");
      const remove = row.querySelector(".comment-delete");
      const isReply = Boolean(comment.parentId);
      const label = isReply ? "답글 삭제" : "댓글 삭제";
      edit.hidden = remove.hidden = false;
      edit.setAttribute("aria-label", isReply ? "답글 수정" : "댓글 수정");
      remove.setAttribute("aria-label", label);
      edit.addEventListener("click", () => openReviewCommentEditor(reviewId, comment, () => {
        if (!card.isConnected) {
          render();
          return;
        }
        renderComments();
        updateCommentPanel();
        const updated = commentList.querySelector(`[data-comment-id="${CSS.escape(comment.id)}"] .comment-edit`);
        (updated || commentButton).focus({ preventScroll: true });
      }));
      remove.addEventListener("click", () => confirmDeletion(
        label,
        hasReplies ? "댓글 내용을 삭제하고 이 댓글에 달린 답글은 남겨요." : "삭제한 내용은 복구할 수 없어요.",
        () => removeComment(comment, isReply),
      ));
    }
    return row;
  }

  function renderComments() {
    const comments = savedReviewComments(saved, reviewId);
    commentsById = new Map(comments.map((comment) => [comment.id, comment]));
    const roots = new Map();
    const parents = new Set(comments.map((comment) => comment.parentId));
    for (const comment of comments) {
      if (!commentsById.has(comment.parentId)) roots.set(comment.id, renderComment(comment, parents.has(comment.id)));
    }
    for (const comment of comments) {
      const parent = roots.get(comment.parentId);
      if (!parent) continue;
      const replies = parent.querySelector(".comment-replies");
      replies.append(renderComment(comment));
      replies.hidden = false;
    }
    const activeComments = countReviewComments(comments).toLocaleString("ko-KR");
    commentCount.textContent = activeComments;
    commentButton.setAttribute("aria-label", `댓글 달기, 댓글 ${activeComments}개`);
    commentList.hidden = roots.size === 0;
    commentList.replaceChildren(...roots.values());
    if (commentList.isConnected) renderAuthorTemperatures(commentList, saved);
  }

  function updateCommentPanel() {
    const composing = Boolean(activeAccount);
    const replyTo = commentsById.get(replyTargets.get(reviewId));
    replyContext.hidden = !replyTo;
    replyContextName.textContent = replyTo ? `${displayProfile(replyTo.author).name}님에게 답글` : "";
    commentField.placeholder = replyTo ? "답글 달기…" : "댓글 달기…";
    commentForm.hidden = !composing;
    const linkedDiscussion = pageUrl.hash === "#review-comments";
    commentEmpty.hidden = !linkedDiscussion || composing || !commentList.hidden;
    commentPanel.hidden = !composing && commentList.hidden && commentEmpty.hidden;
    commentButton.setAttribute("aria-expanded", String(composing));
  }

  function openComposer(commentId = null) {
    if (commentId) replyTargets.set(reviewId, commentId);
    else replyTargets.delete(reviewId);
    if (!activeAccount) {
      openAccountDialog({ reviewId, target: ".comment-form textarea" });
      return;
    }
    updateCommentPanel();
    commentField.focus();
  }

  commentButton.addEventListener("click", () => openComposer());
  commentForm.querySelector(".reply-cancel").addEventListener("click", () => openComposer());
  commentField.addEventListener("input", () => {
    commentPost.disabled = !commentField.value.trim();
    commentError.textContent = "";
  });
  commentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeAccount) return;
    const text = commentField.value.trim();
    if (!text) {
      commentError.textContent = "댓글 내용을 입력해 주세요.";
      return;
    }
    commentError.textContent = "";
    const comment = { id: crypto.randomUUID(), author: activeAccount, text, date: new Date().toISOString() };
    const replyTo = commentsById.get(replyTargets.get(reviewId));
    if (replyTo) {
      comment.parentId = replyTo.parentId || replyTo.id;
      comment.replyToId = replyTo.id;
    }
    try {
      await saveChanges((state) => {
        const review = findReview(state, reviewId);
        if (!review ||
          (replyTo && !savedReviewComments(state, reviewId).some((entry) => entry.id === replyTo.id && !entry.deleted))) {
          throw new Error("Reply target unavailable");
        }
        return {
          ...state,
          comments: { ...state.comments, [reviewId]: [...(state.comments?.[reviewId] || []), comment] },
        };
      });
    } catch {
      commentError.textContent = "댓글을 저장하지 못했어요. 다시 시도해 주세요.";
      return;
    }
    commentForm.reset();
    commentPost.disabled = true;
    replyTargets.delete(reviewId);
    renderComments();
    updateCommentPanel();
    announce.textContent = replyTo ? "답글을 등록했어요." : "댓글을 등록했어요.";
  });

  renderComments();
  updateCommentPanel();
}

function reviewPreviewText(text) {
  const previewLimit = 100;
  const preview = text.replace(/\s+/gu, " ").trim();
  const characters = Array.from(preview);
  if (characters.length <= previewLimit) return preview;
  const excerpt = characters.slice(0, previewLimit).join("");
  const lastSpace = excerpt.lastIndexOf(" ");
  const end = characters[previewLimit] !== " " && lastSpace >= excerpt.length - 12 ? lastSpace : excerpt.length;
  return excerpt.slice(0, end).trimEnd().replace(/[.…]+$/u, "") + "....";
}

function renderReview(review, preloadCover = false) {
  const card = reviewTemplate.content.firstElementChild.cloneNode(true);
  card.id = `review-${review.id}`;
  const profile = displayProfile(review.author);
  avatar(card.querySelector(".avatar"), profile, "mini");
  card.querySelector(".author").textContent = profile.name;
  card.querySelector(".review-author-link").href = reviewAuthorUrl(review.author);
  card.querySelector(".author-temperature").dataset.author = review.author;
  card.querySelector(".date").textContent = formatter.format(new Date(review.date));
  const restaurant = card.querySelector(".restaurant");
  const restaurantName = reviewRestaurantName(review);
  const reviewUrl = reviewPageUrl(review.id);
  restaurant.textContent = restaurantName;
  const mapUrl = review.placeProvider === "google"
    ? googlePlaceUrl(review.placeId, restaurantName)
    : kakaoPlaceUrl(review.placeId);
  if (!isReviewPage || mapUrl) {
    const placeLink = document.createElement("a");
    placeLink.href = isReviewPage ? mapUrl : reviewUrl;
    if (isReviewPage) {
      placeLink.target = "_blank";
      placeLink.rel = "noopener";
    } else {
      placeLink.className = "review-page-link";
    }
    if (review.placeId) placeLink.dataset.reviewPlaceId = review.placeId;
    placeLink.dataset.reviewPlaceProvider = review.placeProvider || "kakao";
    updateReviewPlaceLink(placeLink, restaurantName);
    restaurant.replaceChildren(placeLink);
    if (review.placeProvider === "google" && review.placeId && !review.restaurant?.trim()) {
      renderGoogleReviewTitle(restaurant, placeLink, review.placeId, isReviewPage);
    }
  }
  const category = reviewCategoryName(review);
  if (category !== noReviewCategory) {
    const badge = card.querySelector(".review-category");
    badge.textContent = category;
    badge.hidden = false;
  }
  const body = card.querySelector(".review-body a");
  const reviewText = [review.title, review.body].filter(Boolean).join("\n\n");
  body.textContent = isReviewPage ? reviewText : reviewPreviewText(reviewText);
  if (!isReviewPage) body.href = reviewUrl;
  if (isReviewRating(review.rating)) {
    const rating = card.querySelector(".review-rating");
    rating.querySelector(".rating-stars").style.setProperty("--rating", review.rating);
    rating.querySelector(".rating-value").textContent = `${review.rating} / 5`;
    rating.hidden = false;
  }

  if (review.photos.length) {
    const photoArea = card.querySelector(".photos");
    const { gallery, goTo } = createPhotoGallery(review.photos, (frame, index) => {
      const control = document.createElement(isReviewPage ? "button" : "a");
      const number = index + 1;
      if (isReviewPage) {
        control.type = "button";
        control.setAttribute("aria-label", `${restaurantName} 후기 사진 ${number} 크게 보기`);
        control.addEventListener("click", () => showPhoto(review.photos, index));
      } else {
        control.href = index ? `${reviewUrl}#photo-${number}` : reviewUrl;
        control.setAttribute("aria-label", `${restaurantName} 사진 ${number}에서 후기 보기`);
        control.draggable = false;
      }
      control.append(frame);
      return control;
    }, preloadCover);
    photoArea.append(gallery);
    photoArea.hidden = false;
    const sharedPhoto = isReviewPage && /^#photo-(\d+)$/.exec(pageUrl.hash);
    if (sharedPhoto) requestAnimationFrame(() => goTo(Number(sharedPhoto[1]) - 1));
  }

  bindReviewHeart(card.querySelector(".heart-control"), review.id, card.querySelector(".review-action-error"));
  const commentsLink = card.querySelector(".review-comments-link");
  if (isReviewPage) {
    const discussion = reviewDiscussionTemplate.content.cloneNode(true);
    card.querySelector(".review-actions").append(discussion.querySelector(".comment-open"));
    commentsLink.replaceWith(discussion);
    setupReviewDiscussion(card, review.id);
  } else {
    const count = countReviewComments(saved.comments?.[review.id]).toLocaleString("ko-KR");
    commentsLink.href = reviewUrl + "#review-comments";
    commentsLink.textContent = `댓글 ${count}개`;
    commentsLink.setAttribute("aria-label", `${restaurantName} 댓글 ${count}개 보기`);
  }
  if (isReviewPage && activeAccount === review.author && saved.posts.some((post) => post.id === review.id)) {
    card.querySelector(".review-owner-actions").hidden = false;
    card.querySelector(".review-edit").addEventListener("click", () => openReviewForm(review));
    const remove = card.querySelector(".review-delete");
    remove.addEventListener("click", () => confirmDeletion(
      "삭제",
      "이 후기와 사진, 하트, 댓글이 함께 삭제돼요.",
      () => deleteReview(review, card.querySelector(".review-action-error")),
    ));
  }
  return card;
}

function renderReviewPage(review) {
  const message = byId("empty");
  byId("reviews-title").textContent = "후기 상세";
  message.hidden = Boolean(review);
  if (!review) {
    message.textContent = "이 브라우저에서 후기를 찾을 수 없어요.";
    reviewList.replaceChildren();
    document.title = "후기 상세 · 고등어봉초밥";
    return;
  }
  const card = renderReview(review, true);
  document.title = `${card.querySelector(".restaurant").textContent} 후기 · 고등어봉초밥`;
  reviewList.replaceChildren(card);
  renderAuthorTemperatures(reviewList, saved);
}

function renderReviewList(reviews, emptyMessage) {
  byId("review-count").textContent = `후기 ${reviews.length}개`;
  byId("empty").hidden = reviews.length > 0;
  byId("empty").textContent = emptyMessage;
  reviewList.replaceChildren(...reviews.map((review, index) => renderReview(review, index === 0)));
  renderAuthorTemperatures(reviewList, saved);
}

function renderMyComments() {
  const list = byId("my-comment-list");
  byId("my-comments-sign-in").hidden = Boolean(activeAccount);
  byId("my-comments-empty").hidden = true;
  if (!activeAccount) {
    list.replaceChildren();
    return;
  }
  const wrote = (comment) => comment.author === activeAccount && !comment.deleted;
  const reviewEntries = saved.posts.flatMap((review) =>
    savedReviewComments(saved, review.id).reverse().filter(wrote).map(({ id, date, text, parentId }) => ({
      title: reviewRestaurantName(review),
      source: parentId ? "후기 답글" : "후기 댓글",
      url: reviewCommentUrl(review.id, id),
      date,
      text,
    })),
  );
  const communityEntries = communityTopics(saved).flatMap((topic) =>
    (saved.communityComments?.[topic.id] || []).filter(wrote).map(({ id, date, body, photos }) => ({
      title: topic.title,
      source: "커뮤니티 댓글",
      url: communityCommentUrl(id),
      date,
      text: body,
      photoCount: photos?.length || 0,
    })),
  );
  const entries = [...reviewEntries, ...communityEntries];
  entries.sort((left, right) => (Date.parse(right.date) || 0) - (Date.parse(left.date) || 0));
  byId("my-comments-empty").hidden = entries.length > 0;
  list.replaceChildren(...entries.map(({ title, source, url, date, text, photoCount }) => {
    const item = byId("my-comment-template").content.firstElementChild.cloneNode(true);
    item.querySelector("a").href = url;
    item.querySelector(".my-comment-source").textContent = source;
    item.querySelector(".my-comment-subject").textContent = title;
    const body = item.querySelector(".my-comment-text");
    body.textContent = text;
    body.hidden = !text;
    const media = item.querySelector(".my-comment-media");
    if (photoCount) {
      media.hidden = false;
      media.textContent = `사진 ${photoCount}장`;
    }
    renderDate(item.querySelector("time"), date);
    return item;
  }));
}

function canManageMembers() {
  return managerAccount !== null && activeAccount === managerAccount;
}

async function approveMember(account) {
  if (!canManageMembers()) return;
  const status = byId("management-status");
  let message = "이미 처리된 신청이에요.";
  try {
    const member = saved.members?.[account];
    if (member && isPendingMember(member)) {
      await cloudMembers.approve(account);
      message = `${member.name}님의 가입을 승인했어요.`;
    }
    saved = await refreshSharedState();
  } catch {
    status.textContent = "승인 결과를 저장하지 못했어요. 다시 시도해 주세요.";
    return;
  }
  renderMemberManagement();
  status.textContent = message;
  byId("pending-members-title").focus();
}

function renderMemberManagement() {
  const canManage = canManageMembers();
  const pendingList = byId("pending-members");
  const activityTable = byId("member-activity");
  byId("management-content").hidden = !canManage;
  byId("management-access").hidden = canManage;
  byId("management-login").hidden = sharedAdmin;
  byId("management-browser-unlock").hidden = !sharedAdmin || browserCanView();
  byId("management-browser-access").hidden = !sharedAdmin;
  byId("management-browser-access-state").textContent = browserAccess.required ? "사용 중" : "설정 전";
  byId("management-access-note").textContent = sharedAdmin
    ? "회원 활동을 보려면 열람 비밀번호를 입력해 주세요."
    : "관리자 계정으로 로그인해 주세요.";
  if (!canManage) {
    pendingList.replaceChildren();
    activityTable.replaceChildren();
    byId("management-status").textContent = "";
    return;
  }

  const pending = Object.entries(saved.members || {}).filter(([, member]) => isPendingMember(member));
  byId("pending-member-count").textContent = `${pending.length.toLocaleString("ko-KR")}명`;
  byId("pending-members-empty").hidden = pending.length > 0;
  pendingList.replaceChildren(...pending.map(([account, member]) => {
    const item = document.createElement("li");
    const picture = document.createElement("span");
    picture.setAttribute("aria-hidden", "true");
    avatar(picture, displayProfile(account), "mini");
    const identity = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = member.name;
    identity.append(name);
    if (member.requestedAt) {
      const date = document.createElement("time");
      date.dateTime = member.requestedAt;
      date.className = "muted";
      date.textContent = formatter.format(new Date(member.requestedAt));
      identity.append(date);
    }
    const approve = document.createElement("button");
    approve.type = "button";
    approve.className = "primary";
    approve.textContent = "승인";
    approve.setAttribute("aria-label", `${member.name} 가입 승인`);
    approve.addEventListener("click", () => approveMember(account));
    item.append(picture, identity, approve);
    return item;
  }));

  const members = Object.keys(saved.members || {})
    .filter((id) => hasAccount(id))
    .map((id) => ({ id, name: displayProfile(id).name }))
    .sort((left, right) => left.name.localeCompare(right.name, "ko-KR"));
  const activity = countMemberActivity(saved);
  byId("approved-member-count").textContent = `${members.length.toLocaleString("ko-KR")}명`;
  byId("approved-members-empty").hidden = members.length > 0;
  byId("member-activity-table").hidden = members.length === 0;
  activityTable.replaceChildren(...members.map(({ id, name }) => {
    const row = document.createElement("tr");
    const member = document.createElement("th");
    member.scope = "row";
    const link = document.createElement("a");
    link.href = reviewAuthorUrl(id);
    link.textContent = name;
    member.append(link);
    row.append(member);
    const stats = activity.get(id);
    for (const metric of ["reviews", "sentHearts", "receivedHearts", "comments"]) {
      row.insertCell().textContent = (stats?.[metric] || 0).toLocaleString("ko-KR");
    }
    return row;
  }));
}

function render() {
  const signedIn = Boolean(activeAccount);
  byId("manage-link").hidden = !canManageMembers();
  accountTrigger.hidden = !accountAccessAvailable || signedIn;
  renderNotificationActivity(saved);
  byId("edit-profile").hidden = !signedIn;
  if (isManagementPage) {
    renderMemberManagement();
    return;
  }
  if (isMyCommentsPage) {
    renderMyComments();
    return;
  }
  if (isNotificationsPage) return;
  if (isPopularPage) {
    renderPopularPage();
    return;
  }
  const allReviews = saved.posts;
  if (isReviewPage) {
    renderReviewPage(allReviews.find((review) => review.id === reviewPageId));
    return;
  }
  if (isAuthorPage) {
    const author = hasAccount(reviewAuthorId) ? displayProfile(reviewAuthorId) : null;
    authorProfile.hidden = !author;
    if (author) renderProfileSummary(authorProfile, reviewAuthorId, author);
    byId("reviews-title").textContent = "작성한 후기";
    document.title = author ? `${author.name}님이 쓴 후기 · 고등어봉초밥` : "작성자 후기 · 고등어봉초밥";
    renderReviewList(
      author ? allReviews
        .filter((review) => review.author === reviewAuthorId)
        .sort((left, right) => new Date(right.date) - new Date(left.date)) : [],
      author ? "아직 작성한 후기가 없어요." : "이 브라우저에서 작성자를 찾을 수 없어요.",
    );
    return;
  }
  if (isCommunityPage) {
    renderCommunity();
    refreshCommunityHearts();
    return;
  }
  renderFeedCommunityTopic();
  refreshFeedCommunityRanking();
  const showAll = !signedIn || reviewView === "all";
  byId("reviews-title").textContent = showAll ? "전체 후기" : "내 후기";
  byId("new-review").hidden = !signedIn;
  byId("review-view").hidden = !signedIn;
  reviewViewButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.view === reviewView)));

  const reviews = allReviews.filter((review) => showAll || review.author === activeAccount);
  renderReviewList(reviews, showAll ? "첫 후기를 남겨 보세요." : "아직 작성한 후기가 없어요.");
}

function updateProfilePreview() {
  const profile = displayProfile(activeAccount);
  const name = profileNameInput.value.trim() || profile.name;
  const photo = profilePreviewUrl || profile.photo;
  avatar(profilePreview, { ...profile, initial: Array.from(name)[0], photo }, "profile-preview");
  profilePhotoCount.textContent = photo ? "1/1" : "0/1";
}

function clearProfilePreview() {
  if (profilePreviewUrl) URL.revokeObjectURL(profilePreviewUrl);
  profilePreviewUrl = "";
}

byId("edit-profile").addEventListener("click", () => {
  accountDialog.close();
  myNavButton.focus();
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
    profileError.textContent = unsupportedPhotoMessage;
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
    if (owner !== activeAccount) throw new Error("Account changed");
    await cloudMembers.update({ name, photo });
    saved = await refreshSharedState();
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
  if (reviewDialog.open) return;
  editingReview = null;
  selectedReviewPlace = null;
  reviewPhotos.reset();
  clearRestaurantResults();
});

photoInput.addEventListener("change", () => {
  const files = [...photoInput.files];
  photoInput.value = "";
  const error = byId("review-error");
  if (reviewPhotos.count + files.length > maxReviewPhotos) {
    error.textContent = `후기 사진은 최대 ${maxReviewPhotos}장까지 첨부할 수 있어요.`;
    return;
  }
  if (files.some((file) => !isSupportedPhoto(file))) {
    error.textContent = unsupportedPhotoMessage;
    return;
  }
  error.textContent = "";
  reviewPhotos.add(files);
});

function openReviewForm(review = null, place = null) {
  reviewForm.reset();
  reviewPhotos.reset(review?.photos);
  showReviewCategoryOptions(review ? reviewCategoryName(review) : noReviewCategory);
  editingReview = review;
  selectedReviewPlace = null;
  clearRestaurantResults();
  byId("writer-title").textContent = review ? "후기 수정" : "후기 작성";
  reviewClose.setAttribute("aria-label", review ? "후기 수정 닫기" : "후기 작성 닫기");
  reviewSubmit.textContent = review ? "수정 저장" : "후기 올리기";
  if (review) {
    restaurantInput.value = review.restaurant || review.placeQuery || "";
    reviewBodyInput.value = review.body || "";
    const originalRating = isReviewRating(review.rating) && ratingOptions.querySelector(`input[value="${review.rating}"]`);
    if (originalRating) originalRating.checked = true;
  }
  restaurantSearchStatus.textContent = review?.placeId
    ? "가게를 바꾸려면 검색 결과에서 새 가게를 선택해 주세요."
    : "검색 결과에서 가게를 선택하면 후기가 지도에 표시돼요.";
  if (place) {
    restaurantInput.value = place.name;
    setGoogleReviewPlace(place.id, place.location, place.name);
  }
  updateRatingPicker();
  byId("review-error").textContent = "";
  reviewDialog.showModal();
  (place ? byId("writer-title") : review ? reviewBodyInput : restaurantInput).focus();
}

function startMapReview(place) {
  if (activeAccount) openReviewForm(null, place);
  else openAccountDialog({ place });
}

byId("new-review").addEventListener("click", () => openReviewForm());
document.querySelectorAll("[data-close]").forEach((button) => {
  button.addEventListener("click", () => byId(button.dataset.close).close());
});
async function openAccountDialog(request = null) {
  if (!await accountAccessReady) return;
  reviewLoginRequest = request;
  accountError.hidden = true;
  const signedIn = Boolean(activeAccount);
  byId("account-title").textContent = signedIn ? "내 프로필" : "로그인";
  byId("account-login-view").hidden = signedIn;
  accountProfile.hidden = !signedIn;
  if (signedIn) {
    renderProfileSummary(accountProfile, activeAccount, displayProfile(activeAccount));
  } else {
    memberLoginForm.reset();
    updateMemberLoginDays();
    setReturningMembersVisible(false);
  }
  accountDialog.showModal();
  myNavButton.setAttribute("aria-expanded", "true");
}

function setReturningMembersVisible(visible) {
  memberLoginForm.hidden = !visible;
  returningMember.setAttribute("aria-expanded", String(visible));
  memberLoginError.hidden = true;
  accountError.hidden = true;
  if (visible) memberLoginName.focus();
}

function showMemberLoginError(message) {
  memberLoginError.hidden = false;
  memberLoginError.textContent = message;
}

memberLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = memberLoginName.value.trim();
  const month = Number(memberLoginMonth.value);
  const day = Number(memberLoginDay.value);
  if (!name) {
    showMemberLoginError("가입할 때 입력한 이름을 적어 주세요.");
    memberLoginName.focus();
    return;
  }
  const submit = memberLoginForm.querySelector("[type=submit]");
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    if (sharedAccount) await cloudMembers.signOut();
    const result = await cloudMembers.signIn(name, month, day);
    if (result === "access_required") {
      accountDialog.close();
      showBrowserAccessGate();
      return;
    }
    if (result === "admin_verification") {
      accountDialog.close();
      showAdminLogin(true);
      return;
    }
    if (result !== "ok") {
      showMemberLoginError(result === "limited"
        ? "시도가 많아요. 잠시 후 다시 시도해 주세요."
        : "가입 정보를 찾지 못했어요. 이름과 생일을 확인해 주세요.");
      return;
    }
    saved = await refreshSharedState();
    if (!hasAccount(sharedAccount)) {
      showMemberLoginError("가입 승인 대기 중이에요. 관리자 승인 후 로그인할 수 있어요.");
      return;
    }
    memberLoginError.hidden = true;
    finishSignIn(sharedAccount);
  } catch {
    showMemberLoginError("서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.");
  } finally {
    submit.disabled = false;
  }
});

memberLoginForm.addEventListener("input", () => {
  memberLoginError.hidden = true;
  accountError.hidden = true;
});

function finishSignIn(account) {
  const request = reviewLoginRequest;
  reviewLoginRequest = null;
  applySharedAccount();
  reviewView = new URL(window.location.href).searchParams.get("view") === "mine" ? "mine" : "all";
  accountDialog.close();
  render();
  const place = account && (request?.place || takeSignupPlace());
  if (place) {
    openReviewForm(null, place);
    return;
  }
  if (account && request?.showProfileAfterLogin) {
    myNavButton.focus();
    openAccountDialog();
    return;
  }
  if (account && request?.communityTopicId) {
    openCommunityComment(request.communityTopicId, null, request.communityReplyToId);
    return;
  }
  if (account && request?.communityHeartId) {
    byId(communityCommentAnchor(request.communityHeartId))?.querySelector(".comment-like")?.focus();
    return;
  }
  if (account && request?.createCommunityTopic) {
    openCommunityTopicForm();
    return;
  }
  const target = account && request && byId(`review-${request.reviewId}`)?.querySelector(request.target);
  (target || (account ? myNavButton : accountTrigger)).focus();
}

accountTrigger.addEventListener("click", () => openAccountDialog());
returningMember.addEventListener("click", () => setReturningMembersVisible(memberLoginForm.hidden));
myNavButton.addEventListener("click", () => openAccountDialog({ showProfileAfterLogin: true }));
accountDialog.addEventListener("close", () => myNavButton.setAttribute("aria-expanded", String(accountDialog.open)));
function showAdminLogin(fromMemberForm = false) {
  if (sharedAdmin && activeAccount === managerAccount) {
    if (!isManagementPage) location.assign("./?manage=1");
    return;
  }
  byId("admin-login-prompt").hidden = !fromMemberForm;
  byId("admin-login-error").hidden = true;
  byId("admin-login-form").reset();
  byId("admin-login-dialog").showModal();
}

byId("management-login").addEventListener("click", () => showAdminLogin());
byId("management-browser-unlock").addEventListener("click", showBrowserAccessGate);
if (isManagementPage && pageUrl.searchParams.get("access") === "saved") {
  byId("management-browser-access-status").textContent = "열람 비밀번호를 저장했어요. 공지한 비밀번호로 접속할 수 있어요.";
  pageUrl.searchParams.delete("access");
  history.replaceState(null, "", pageUrl);
}
byId("admin-login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector("[type=submit]");
  const error = byId("admin-login-error");
  if (submit.disabled) return;
  submit.disabled = true;
  error.hidden = true;
  try {
    await cloudMembers.adminSignIn(byId("admin-email").value.trim(), byId("admin-password").value);
    saved = await refreshSharedState();
    if (!sharedAdmin) {
      await cloudMembers.signOut();
      saved = await refreshSharedState();
      throw new Error("Administrator required");
    }
    form.reset();
    byId("admin-login-dialog").close();
    if (!isManagementPage || !browserCanView()) {
      location.assign("./?manage=1");
      return;
    }
    finishSignIn(sharedAccount);
  } catch {
    error.textContent = "관리자 계정으로 로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.";
    error.hidden = false;
  } finally {
    submit.disabled = false;
  }
});
byId("my-comments-login").addEventListener("click", () => openAccountDialog());
byId("notifications-login").addEventListener("click", () => openAccountDialog());
signOut.addEventListener("click", async () => {
  signOut.disabled = true;
  try {
    await cloudMembers.signOut();
    saved = await refreshSharedState();
    finishSignIn(null);
  } catch {
    accountError.textContent = "로그아웃을 완료하지 못했어요. 다시 시도해 주세요.";
    accountError.hidden = false;
  } finally {
    signOut.disabled = false;
  }
});
byId("account-login-view").querySelector(".join-link").addEventListener("click", () => {
  if (!reviewLoginRequest?.place) return;
  try {
    sessionStorage.setItem(mapReviewSignupKey, JSON.stringify(reviewLoginRequest.place));
  } catch {
    // Signup can continue when session storage is unavailable.
  }
});

function setReviewView(view) {
  reviewView = view;
  const url = new URL(window.location.href);
  if (view === "mine") url.searchParams.set("view", "mine");
  else url.searchParams.delete("view");
  history.replaceState(null, "", url);
  render();
}

reviewViewButtons.forEach((button) => button.addEventListener("click", () => setReviewView(button.dataset.view)));
byId("profile-my-reviews").addEventListener("click", (event) => {
  if (isReviewPage || isAuthorPage || isManagementPage || isCommunityPage || isMyCommentsPage || isNotificationsPage || isPopularPage || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  accountDialog.close();
  setReviewView("mine");
  const heading = byId("reviews-title");
  heading.focus();
  heading.scrollIntoView({ block: "start" });
});
reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (reviewSubmit.disabled || !activeAccount) return;
  const error = byId("review-error");
  const previous = editingReview;
  const restaurant = restaurantInput.value.trim();
  const selected = selectedReviewPlace;
  const body = reviewBodyInput.value.trim();
  const category = normalizeReviewCategory(reviewCategoryInput.value);
  const rating = Number(ratingOptions.querySelector(":checked")?.value ?? 0);
  error.textContent = "";
  if (!restaurant || !body) {
    error.textContent = "음식점 이름과 후기를 입력해 주세요.";
    return;
  }
  if (reservedReviewCategory(category)) {
    error.textContent = "다른 카테고리 이름을 입력해 주세요.";
    reviewCategoryInput.focus();
    return;
  }
  if (reviewPhotos.count > maxReviewPhotos) {
    error.textContent = `후기 사진은 최대 ${maxReviewPhotos}장까지 첨부할 수 있어요.`;
    return;
  }

  const author = activeAccount;
  reviewSubmit.disabled = true;
  reviewClose.disabled = true;
  reviewPhotos.setBusy(true);
  let photos;
  let staleReview = false;
  try {
    photos = await reviewPhotos.encode();
    const updates = {
      body,
      category: undefined,
      categoryName: category === noReviewCategory ? undefined : category,
      photos,
      rating: isReviewRating(rating) ? rating : undefined,
      restaurant: undefined,
      placeId: undefined,
      placeQuery: undefined,
      placeProvider: undefined,
    };
    if (selected) {
      updates.placeId = selected.place.id;
      updates.placeQuery = selected.query;
      updates.placeProvider = selected.place.provider;
      if (previous?.placeId === updates.placeId && previous.placeProvider === updates.placeProvider) {
        updates.restaurant = previous.restaurant;
      }
    } else if (previous?.placeId && restaurant === (previous.restaurant || previous.placeQuery)?.trim()) {
      updates.restaurant = previous.restaurant;
      updates.placeId = previous.placeId;
      updates.placeQuery = previous.placeQuery;
      updates.placeProvider = previous.placeProvider;
    } else {
      updates.restaurant = restaurant;
    }
    await saveChanges((state) => {
      if (!previous) {
        const review = { id: crypto.randomUUID(), author, date: new Date().toISOString(), ...updates };
        return { ...state, posts: [review, ...state.posts] };
      }
      const current = state.posts.find((post) => post.id === previous.id && post.author === author);
      if (!current || JSON.stringify(current) !== JSON.stringify(previous)) {
        staleReview = true;
        throw new Error("Review changed");
      }
      const posts = state.posts.map((post) => post === current ? { ...current, ...updates } : post);
      return { ...state, posts };
    });
  } catch {
    if (staleReview) error.textContent = "다른 탭에서 이 후기가 변경됐어요. 새로고침 후 다시 시도해 주세요.";
    else if (photos) error.textContent = "브라우저에 저장할 수 없습니다. 사진을 줄여 다시 시도해 주세요.";
    else error.textContent = "사진을 읽지 못했습니다. 다른 사진으로 다시 시도해 주세요.";
    return;
  } finally {
    reviewSubmit.disabled = false;
    reviewClose.disabled = false;
    reviewPhotos.setBusy(false);
  }
  reviewDialog.close();
  document.dispatchEvent(new Event("review-categories-changed"));
  const commentDraft = previous && reviewList.querySelector(".comment-form textarea")?.value;
  if (selected) {
    if (!previous) document.dispatchEvent(new CustomEvent("review-place-posted", { detail: selected.place }));
  }
  render();
  if (commentDraft) {
    reviewList.querySelector(".comment-form textarea").value = commentDraft;
    reviewList.querySelector(".comment-post").disabled = !commentDraft.trim();
  }
  if (previous) reviewList.querySelector(".review-edit")?.focus();
  announce.textContent = previous ? "후기를 수정했어요." : "후기를 올렸습니다.";
});
reviewDialog.addEventListener("cancel", (event) => {
  if (reviewSubmit.disabled) event.preventDefault();
});

function takeSignupPlace() {
  if (isReviewPage || isAuthorPage || isManagementPage || isCommunityPage || isMyCommentsPage || isNotificationsPage || isPopularPage) return null;
  try {
    const place = JSON.parse(sessionStorage.getItem(mapReviewSignupKey));
    sessionStorage.removeItem(mapReviewSignupKey);
    return place?.id && place.name ? place : null;
  } catch {
    return null;
  }
}

if (isManagementPage) {
  byId("site-hero").hidden = true;
  byId("review-area").hidden = true;
  byId("member-management").hidden = false;
  document.title = "회원 관리 · 고등어봉초밥";
}
if (isManagementPage || isAuthorPage || isMyCommentsPage || isNotificationsPage || isPopularPage) byId("bottom-feed").removeAttribute("aria-current");
if (isPopularPage) {
  byId("site-hero").hidden = true;
  byId("reviews").hidden = true;
  byId("popular").hidden = false;
  popularLink.setAttribute("aria-current", "page");
  document.title = "인기글 · 고등어봉초밥";
  setupPopularPage();
}
if (isNotificationsPage) {
  byId("site-hero").hidden = true;
  byId("reviews").hidden = true;
  byId("notifications").hidden = false;
  byId("bottom-notifications").setAttribute("aria-current", "page");
  document.title = "알림 · 고등어봉초밥";
}
if (isMyCommentsPage) {
  byId("site-hero").hidden = true;
  byId("reviews").hidden = true;
  byId("my-comments").hidden = false;
  myNavButton.setAttribute("aria-current", "page");
  document.title = "내가 쓴 댓글 · 고등어봉초밥";
}
function showMainTab() {
  const feedLink = byId("bottom-feed");
  const communityLink = byId("bottom-community");
  byId("site-hero").hidden = isCommunityPage;
  if (isCommunityPage) byId("feed-community-topic").hidden = true;
  byId("reviews").hidden = isCommunityPage;
  byId("community").hidden = !isCommunityPage;
  (isCommunityPage ? feedLink : communityLink).removeAttribute("aria-current");
  (isCommunityPage ? communityLink : feedLink).setAttribute("aria-current", "page");
  document.title = isCommunityPage ? "커뮤니티 · 고등어봉초밥" : "고등어봉초밥";
}

function openMainTab(url, scrollToSection) {
  if (!browserCanView()) {
    lockExpiredBrowser();
    return;
  }
  isCommunityPage = url.searchParams.get("tab") === "community";
  reviewView = url.searchParams.get("view") === "mine" ? "mine" : "all";
  showMainTab();
  if (accountAccessAvailable) render();
  if (!isCommunityPage) document.dispatchEvent(new Event("feed-view-opened"));
  if (scrollToSection) {
    if (!isCommunityPage && url.hash === "#reviews") {
      byId("reviews").scrollIntoView({ block: "start" });
      byId("reviews-title").focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
    }
  }
  if (isCommunityPage && url.hash) focusLinkedCommunityDiscussion();
  if (Date.now() - lastContentRead > 15000) refreshWhenVisible();
}

if (isMainTabPage) {
  showMainTab();
  setupCommunity();
  for (const link of [byId("bottom-feed"), byId("bottom-community")]) {
    link.addEventListener("click", (event) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const url = new URL(link.href);
      if (url.href !== window.location.href) history.pushState(null, "", url);
      openMainTab(url, true);
    });
  }
  window.addEventListener("popstate", () => openMainTab(new URL(window.location.href), false));
  document.addEventListener("visibilitychange", refreshFeedCommunityRanking);
}
if (isReviewPage || isAuthorPage) {
  byId("site-hero").hidden = true;
  byId("review-page-back").hidden = false;
}
if (isAuthorPage) {
  byId("reviews").classList.add("author-page");
  if (pageUrl.hash === "#reviews-title") {
    pageUrl.hash = "";
    history.replaceState(null, "", pageUrl);
    window.scrollTo(0, 0);
  }
}
if (isReviewPage) {
  byId("reviews").classList.add("review-page");
  byId("review-section-head").classList.add("sr-only");
}
accountAccessReady.then(async (ready) => {
  byId("storage-status").hidden = ready || browserAccess.required;
  profileDetailsPending = false;
  if (initialContentShown) {
    byId("manage-link").hidden = !canManageMembers();
    renderNotificationActivity(saved);
    renderAuthorTemperatures(reviewList, saved);
  } else {
    render();
  }
  if (isCommunityPage) focusLinkedCommunityDiscussion();
  if (isReviewPage && pageUrl.hash === "#review-comments") {
    byId("review-comments")?.scrollIntoView({ block: "start" });
  } else if (isReviewPage && pageUrl.hash.startsWith("#comment-")) {
    document.querySelector(".comment-item:target")?.scrollIntoView({ block: "center" });
  }
  if (activeAccount) {
    const place = takeSignupPlace();
    if (place) {
      await browserGuideReady;
      openReviewForm(null, place);
    }
  }
});

function canRefreshVisibleContent() {
  return !document.hidden && browserCanView()
    && !reviewList.contains(document.activeElement) && !document.querySelector("dialog[open]");
}

async function refreshWhenVisible() {
  if (!await accountAccessReady || contentRefreshPending || !canRefreshVisibleContent()) return;
  contentRefreshPending = true;
  try {
    const state = await refreshSharedState();
    if (!canRefreshVisibleContent()) return;
    lastContentRead = Date.now();
    if (JSON.stringify(state) === JSON.stringify(saved) && !isPopularPage) return;
    saved = state;
    applySharedAccount();
    render();
  } catch {
    // A temporary connectivity issue should not erase the view.
  } finally {
    contentRefreshPending = false;
  }
}
document.addEventListener("visibilitychange", refreshWhenVisible);
window.addEventListener("pageshow", ({ persisted }) => { if (persisted) refreshWhenVisible(); });

const loginEntry = pageUrl.searchParams.get("login");
if (loginEntry === "1" || (isManagementPage && loginEntry === "admin")) {
  Promise.all([accountAccessReady, browserGuideReady]).then(([ready]) => {
    const currentUrl = new URL(window.location.href);
    if (!ready || currentUrl.searchParams.get("login") !== loginEntry) return;
    currentUrl.searchParams.delete("login");
    history.replaceState(null, "", currentUrl);
    if (loginEntry === "admin") {
      if (!sharedAdmin) showAdminLogin();
    } else {
      openAccountDialog();
    }
  });
}
