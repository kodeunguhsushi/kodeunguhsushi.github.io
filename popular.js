const popularReviewWindow = 7 * 24 * 60 * 60 * 1000;
const memberRankingLabels = { reviews: "후기", comments: "댓글", hearts: "하트" };
const popularReviewPassageLimit = 60;
const popularReviewShortLength = 160;
const popularReviewPassageCount = 4;
const popularReviewTopics = [
  /메뉴|주문|시켰|먹었|추천|안주|세트/u,
  /맛|향|풍미|식감|고소|짭짤|담백|바삭|달달|싱싱/u,
  /분위기|자리|테이블|조용|친절|서비스|매장|좌석/u,
  /웨이팅|대기|예약|포장|가격|가성비|주차|주말|평일|영업|마감/u,
];
const popularReviewSentences = typeof Intl.Segmenter === "function"
  ? new Intl.Segmenter("ko", { granularity: "sentence" }) : null;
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

function splitPopularReviewPassage(passage) {
  const parts = [];
  let words = [];
  let length = 0;
  for (const word of passage.split(" ")) {
    if (words.length && length + word.length > popularReviewPassageLimit) {
      parts.push(words.join(" "));
      words = [];
      length = 0;
    }
    words.push(word);
    length += word.length + 1;
  }
  if (words.length) parts.push(words.join(" "));
  return parts;
}

function summarizePopularReview({ body, title }) {
  const text = body?.trim() || title?.trim() || "";
  const normalized = text.replace(/\s+/g, " ");
  if (normalized.length <= popularReviewShortLength) return normalized;

  const passages = new Set(text.split(/\r?\n/).flatMap((line) => {
    const paragraph = line.replace(/\s+/g, " ").trim();
    if (!paragraph) return [];
    const sentences = popularReviewSentences
      ? Array.from(popularReviewSentences.segment(paragraph), ({ segment }) => segment.trim())
      : paragraph.replace(/([.!?。])\s+/gu, "$1\n").split("\n");
    return sentences.flatMap((sentence) => sentence
      .replace(/([,;]|어요|아요|여요|워요|져요|해요|세요|습니다|입니다|예요|네요|군요|거든요|했음|좋음)\s+/gu, "$1\n")
      .split("\n")
      .flatMap(splitPopularReviewPassage));
  }));
  const entries = [...passages].map((passage, index) => ({
    passage, index, section: Math.floor(index * popularReviewPassageCount / passages.size),
    topics: popularReviewTopics.filter((topic) => topic.test(passage)),
  }));
  const coveredTopics = new Set();
  const coveredSections = new Set();
  const selected = [];
  const score = ({ passage, section, topics }) => topics.reduce((sum, topic) =>
    sum + (coveredTopics.has(topic) ? 1 : 3), 0)
    + (coveredSections.has(section) ? 0 : 1.25)
    + Math.min(passage.length / 36, 1);
  while (selected.length < popularReviewPassageCount && entries.length) {
    entries.sort((left, right) => score(right) - score(left) || left.index - right.index);
    const best = entries.shift();
    selected.push(best);
    coveredSections.add(best.section);
    for (const topic of best.topics) coveredTopics.add(topic);
  }
  const summary = selected.sort((left, right) => left.index - right.index).map(({ passage }) => {
    const characters = Array.from(passage.replace(/[,;]$/u, ""));
    return characters.length > popularReviewPassageLimit
      ? characters.slice(0, popularReviewPassageLimit - 1).join("") + "…" : characters.join("");
  }).join(" · ");
  return summary.length < normalized.length ? summary : normalized;
}

function renderMemberRanking() {
  const activity = countMemberActivity(saved, { includeCommunity: true });
  const isHeartRanking = memberRankingMetric === "hearts";
  const ranked = Object.keys(saved.members || {})
    .filter((account) => hasAccount(account))
    .map((account) => {
      const stats = activity.get(account);
      const { sentHearts = 0, receivedHearts = 0 } = stats || {};
      const count = isHeartRanking ? sentHearts + receivedHearts : stats?.[memberRankingMetric] || 0;
      return { account, profile: displayProfile(account), count, sentHearts, receivedHearts };
    })
    .filter(({ count }) => count > 0)
    .sort((left, right) => right.count - left.count
      || left.profile.name.localeCompare(right.profile.name, "ko-KR")
      || left.account.localeCompare(right.account));
  const unit = memberRankingLabels[memberRankingMetric];
  let rank = 0;
  byId("member-ranking-empty").hidden = ranked.length > 0;
  byId("member-ranking-list").replaceChildren(...ranked.map(({ account, profile, count, sentHearts, receivedHearts }, index) => {
    if (index === 0 || count !== ranked[index - 1].count) rank = index + 1;
    const item = byId("member-ranking-template").content.firstElementChild.cloneNode(true);
    item.querySelector(".ranking-position").textContent = `${rank}위`;
    const link = item.querySelector("a");
    link.href = reviewAuthorUrl(account);
    avatar(link.querySelector(".avatar"), profile, "mini");
    link.querySelector("strong").textContent = profile.name;
    item.querySelector(".ranking-total").textContent = `${unit} ${count.toLocaleString("ko-KR")}개`;
    if (isHeartRanking) {
      const breakdown = item.querySelector(".ranking-breakdown");
      breakdown.textContent = `보낸 ${sentHearts.toLocaleString("ko-KR")} · 받은 ${receivedHearts.toLocaleString("ko-KR")}`;
      breakdown.hidden = false;
    }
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
  if (memberRankingMetric === "hearts") refreshCommunityHearts();

  const reviews = rankPopularReviews(saved.posts, contentRows.values(), Date.now());
  byId("popular-review-empty").hidden = reviews.length > 0;
  byId("popular-review-list").replaceChildren(...reviews.map(({ review, hearts, comments }, index) => {
    const item = byId("popular-review-template").content.firstElementChild.cloneNode(true);
    item.querySelector(".ranking-position").textContent = `${index + 1}위`;
    const link = item.querySelector("a");
    link.href = reviewPageUrl(review.id);
    link.querySelector("strong").textContent = reviewRestaurantName(review);
    link.querySelector(".review-category").textContent = reviewCategoryName(review);
    link.querySelector(".popular-review-author").textContent = displayProfile(review.author).name;
    item.querySelector(".ranking-score").textContent = `하트 ${hearts.toLocaleString("ko-KR")} · 댓글 ${comments.toLocaleString("ko-KR")}`;
    const summary = item.querySelector(".popular-review-summary");
    summary.textContent = summarizePopularReview(review);
    summary.hidden = !summary.textContent;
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
      if (memberRankingMetric === "hearts") refreshCommunityHearts();
    });
  }
  byId("popular-login").addEventListener("click", () => openAccountDialog());
}
