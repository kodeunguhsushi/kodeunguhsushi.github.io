const popularReviewWindow = 7 * 24 * 60 * 60 * 1000;
const memberRankingLabels = { reviews: "후기", comments: "댓글", sentHearts: "하트" };
let memberRankingMetric = "reviews";

function rankPopularReviews(reviews, rows, now) {
  const recent = new Map(reviews.map((review) => [review.id, { review, hearts: 0, comments: 0 }]));
  for (const { kind, parent_key, owner_id, payload, created_at } of rows) {
    if (kind !== "review_heart" && kind !== "review_comment") continue;
    const time = Date.parse(created_at);
    if (!(time > now - popularReviewWindow && time <= now) || payload?.deleted) continue;
    const entry = recent.get(scopedId(parent_key));
    if (!entry) continue;
    if (kind === "review_comment") entry.comments++;
    else if (owner_id !== entry.review.author) entry.hearts++;
  }
  return [...recent.values()]
    .filter(({ hearts, comments }) => hearts + comments > 0)
    .sort((left, right) => right.hearts + right.comments - left.hearts - left.comments
      || Date.parse(right.review.date) - Date.parse(left.review.date)
      || left.review.id.localeCompare(right.review.id))
    .slice(0, 5);
}

function renderMemberRanking() {
  const activity = countMemberActivity(saved, { includeCommunity: true });
  const ranked = Object.keys(saved.members || {})
    .filter((account) => hasAccount(account))
    .map((account) => ({ account, profile: displayProfile(account), count: activity.get(account)?.[memberRankingMetric] || 0 }))
    .filter(({ count }) => count > 0)
    .sort((left, right) => right.count - left.count
      || left.profile.name.localeCompare(right.profile.name, "ko-KR")
      || left.account.localeCompare(right.account));
  const unit = memberRankingLabels[memberRankingMetric];
  let rank = 0;
  byId("member-ranking-empty").hidden = ranked.length > 0;
  byId("member-ranking-list").replaceChildren(...ranked.map(({ account, profile, count }, index) => {
    if (index === 0 || count !== ranked[index - 1].count) rank = index + 1;
    const item = byId("member-ranking-template").content.firstElementChild.cloneNode(true);
    item.querySelector(".ranking-position").textContent = `${rank}위`;
    const link = item.querySelector("a");
    link.href = reviewAuthorUrl(account);
    avatar(link.querySelector(".avatar"), profile, "mini");
    link.querySelector("strong").textContent = profile.name;
    item.querySelector(".ranking-score").textContent = `${unit} ${count.toLocaleString("ko-KR")}개`;
    return item;
  }));
}

function renderPopularPage() {
  const allowed = Boolean(activeAccount) && accountAccessAvailable && browserCanView();
  byId("popular-login-card").hidden = !accountAccessAvailable || allowed;
  byId("popular-content").hidden = !allowed;
  if (!allowed) {
    byId("member-ranking-list").replaceChildren();
    byId("popular-review-list").replaceChildren();
    return;
  }

  renderMemberRanking();
  if (memberRankingMetric === "sentHearts") refreshCommunityHearts();

  const reviews = rankPopularReviews(saved.posts, contentRows.values(), Date.now());
  byId("popular-review-empty").hidden = reviews.length > 0;
  byId("popular-review-list").replaceChildren(...reviews.map(({ review, hearts, comments }, index) => {
    const item = byId("popular-review-template").content.firstElementChild.cloneNode(true);
    item.querySelector(".ranking-position").textContent = `${index + 1}위`;
    const link = item.querySelector("a");
    link.href = reviewPageUrl(review.id);
    link.querySelector("strong").textContent = reviewRestaurantName(review);
    link.querySelector(".popular-review-author").textContent = displayProfile(review.author).name;
    item.querySelector(".ranking-score").textContent = `하트 ${hearts.toLocaleString("ko-KR")} · 댓글 ${comments.toLocaleString("ko-KR")}`;
    return item;
  }));
}

function setupPopularPage() {
  const buttons = [...byId("member-ranking-filters").querySelectorAll("button")];
  for (const button of buttons) {
    button.addEventListener("click", () => {
      memberRankingMetric = button.dataset.metric;
      for (const option of buttons) option.setAttribute("aria-pressed", String(option === button));
      renderMemberRanking();
      if (memberRankingMetric === "sentHearts") refreshCommunityHearts();
    });
  }
  byId("popular-login").addEventListener("click", () => openAccountDialog());
}
