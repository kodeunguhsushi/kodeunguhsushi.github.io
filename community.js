const communityTopicDuration = 7 * 24 * 60 * 60 * 1000;
const feedCommunityRankingInterval = 24 * 60 * 60 * 1000;
const feedCommunityRankingKey = "godeungeo-featured-community-ranking";
const communityDeadlineFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});
let communityRefreshTimer;
let feedCommunityTimer;
let feedCommunityRankingTimer;
let lastFeedCommunityRankingAttempt = 0;
let feedCommunityRanking = readFeedCommunityRanking();
let feedCommunitySnapshot;
let displayedFeedTopic;
let nextCommunityDeadline = Infinity;
let editingCommunityTopic = null;
let editingCommunityComment = null;
let communityCommentPhotos;

let communityHearts = new Map();
let communityHeartRequest = null;
let communityHeartVersion = 0;
const pendingCommunityHearts = new Set();

function communityCommentHearts(commentId) {
  return communityHearts.get(commentId) || [];
}

function refreshCommunityHearts() {
  if (communityHeartRequest || !browserCanView() || (!isCommunityPage && !(isPopularPage && activeAccount))) return;
  const version = communityHeartVersion;
  communityHeartRequest = cloudRows("sushi_topic_comment_hearts", "comment_key,owner_id", "key").then((rows) => {
    if (version !== communityHeartVersion || !browserCanView()) return;
    const next = new Map();
    for (const { comment_key, owner_id } of rows) {
      const id = scopedId(comment_key);
      if (!next.has(id)) next.set(id, []);
      next.get(id).push(owner_id);
    }
    if (JSON.stringify([...next]) === JSON.stringify([...communityHearts])) return;
    communityHearts = next;
    if (isCommunityPage) renderCommunity();
    else if (isPopularPage && activeAccount && memberRankingMetric === "sentHearts") renderMemberRanking();
  }).catch(() => {}).finally(() => { communityHeartRequest = null; });
}

function bindCommunityHeart(control, topicId, commentId) {
  const heart = control.querySelector(".comment-like");
  const count = control.querySelector(".like-count");
  const likes = communityCommentHearts(commentId);
  heart.setAttribute("aria-pressed", String(likes.includes(activeAccount)));
  heart.disabled = pendingCommunityHearts.has(commentId);
  count.textContent = likes.length.toLocaleString("ko-KR");
  count.setAttribute("aria-label", `댓글 좋아요를 누른 사람 ${count.textContent}명 보기`);
  count.addEventListener("click", () => openLikedProfiles({ source: "community", commentId }));
  heart.addEventListener("click", async () => {
    const account = activeAccount;
    if (!account) {
      openAccountDialog({ communityHeartId: commentId });
      return;
    }
    if (pendingCommunityHearts.has(commentId)) return;
    pendingCommunityHearts.add(commentId);
    heart.disabled = true;
    showCommunityActionError();
    const removing = communityCommentHearts(commentId).includes(account);
    try {
      const key = "topic_comment:" + commentId;
      const table = cloudClient.from("sushi_topic_comment_hearts");
      await cloudRequest(removing
        ? table.delete().eq("comment_key", key).eq("owner_id", account)
        : table.upsert({ comment_key: key }, { onConflict: "comment_key,owner_id", ignoreDuplicates: true, defaultToNull: false }));
      communityHeartVersion++;
      const current = communityCommentHearts(commentId).filter((id) => id !== account);
      if (!removing) current.push(account);
      communityHearts.set(commentId, current);
    } catch {
      showCommunityActionError("하트를 저장하지 못했어요. 다시 시도해 주세요.");
      return;
    } finally {
      pendingCommunityHearts.delete(commentId);
      heart.disabled = false;
    }
    renderCommunity(topicId);
    byId(communityCommentAnchor(commentId))?.querySelector(".comment-like").focus({ preventScroll: true });
  });
}

function communityTopicScore(topic, state) {
  return (state.communityComments?.[topic.id] || []).reduce((score, comment) =>
    score + (comment.deleted ? 0 : 1 + communityCommentHearts(comment.id).length), 0);
}

function orderCommunityComments(comments) {
  const byId = new Map(comments.map((comment) => [comment.id, comment]));
  const replies = new Map();
  const replyCounts = new Map();
  const roots = [];
  for (const comment of comments) {
    const parent = byId.get(comment.parentId);
    if (parent && !parent.parentId && parent !== comment) {
      if (comment.deleted) continue;
      if (!replies.has(parent.id)) replies.set(parent.id, []);
      replies.get(parent.id).push(comment);
      if (comment.replyToId && comment.replyToId !== parent.id) {
        replyCounts.set(comment.replyToId, (replyCounts.get(comment.replyToId) || 0) + 1);
      }
    } else if (!comment.deleted || !comment.parentId) {
      roots.push(comment);
    }
  }
  const rank = (comments, count) => comments.sort((a, b) =>
    (communityCommentHearts(b.id).length + count(b)) - (communityCommentHearts(a.id).length + count(a))
    || (b.date || "").localeCompare(a.date || ""));
  const visible = roots.filter((comment) => !comment.deleted || replies.has(comment.id));
  const ordered = rank(visible, (comment) => replies.get(comment.id)?.length || 0);
  return ordered.map((comment) => ({
    comment,
    replies: rank(replies.get(comment.id) || [], (reply) => replyCounts.get(reply.id) || 0),
  }));
}


function communityTopics(state) {
  return state.communityTopics || [];
}

function canEditCommunityTopic(topic) {
  return Boolean(activeAccount) && topic.author === activeAccount;
}

function showCommunityActionError(message = "") {
  const error = byId("community-action-error");
  error.textContent = message;
  error.hidden = !message;
}

function confirmCommunityTopicDeletion(topicId) {
  showCommunityActionError();
  confirmDeletion("발제 삭제", "이 발제에 달린 댓글과 첨부 사진도 함께 삭제돼요.", async () => {
    try {
      await saveChanges((state) => {
        const topic = communityTopics(state).find(({ id }) => id === topicId);
        if (!topic || !canEditCommunityTopic(topic)) throw new Error("Topic unavailable");
        const remaining = { ...state, communityComments: withoutEntry(state.communityComments, topicId) };
        return { ...remaining, communityTopics: state.communityTopics.filter(({ id }) => id !== topicId) };
      });
    } catch {
      showCommunityActionError("발제를 삭제하지 못했어요. 새로고침 후 다시 시도해 주세요.");
      return;
    }
    renderCommunity();
    byId("new-community-topic").focus();
    announce.textContent = "발제를 삭제했어요.";
  });
}

function confirmCommunityCommentDeletion(topicId, commentId) {
  showCommunityActionError();
  confirmDeletion("댓글 삭제", "댓글과 첨부 사진이 함께 삭제돼요.", async () => {
    try {
      await saveChanges((state) => {
        const comments = state.communityComments?.[topicId] || [];
        const comment = comments.find(({ id }) => id === commentId);
        if (!activeAccount || !comment || comment.deleted || comment.author !== activeAccount) throw new Error("Comment unavailable");
        const remaining = comments.map((entry) => entry === comment ? {
          id: comment.id, author: comment.author, date: comment.date, parentId: comment.parentId, deleted: true,
        } : entry);
        return {
          ...state,
          communityComments: { ...state.communityComments, [topicId]: remaining },
        };
      });
    } catch {
      showCommunityActionError("댓글을 삭제하지 못했어요. 새로고침 후 다시 시도해 주세요.");
      return;
    }
    renderCommunity(topicId);
    byId("community-topic-" + topicId)?.querySelector(".community-reply").focus();
    announce.textContent = "댓글을 삭제했어요.";
  });
}

function communityCommentAnchor(id) {
  return "community-comment-" + id;
}

function communityCommentUrl(id) {
  return "./?tab=community#" + encodeURIComponent(communityCommentAnchor(id));
}

function focusLinkedCommunityDiscussion() {
  const topic = document.querySelector(".community-card[id]:target");
  if (topic) {
    topic.querySelector("details").open = true;
    topic.querySelector("h3").focus({ preventScroll: true });
    topic.scrollIntoView({ block: "start" });
    return;
  }
  const comment = document.querySelector(".community-comment:target");
  if (!comment) return;
  comment.closest("details").open = true;
  comment.focus({ preventScroll: true });
  comment.scrollIntoView({ block: "center" });
}

function renderCommunityAuthor(container, account, summary) {
  const profile = summary ? { ...summary, initial: Array.from(summary.name)[0] } : displayProfile(account);
  avatar(container.querySelector(".avatar"), profile, "mini");
  const link = container.querySelector(".community-profile-link");
  link.querySelector("strong").textContent = profile.name;
  if (summary?.approved || hasAccount(account)) link.href = reviewAuthorUrl(account);
}

function renderCommunityComment(comment, topicId) {
  const item = byId("community-comment-template").content.firstElementChild.cloneNode(true);
  item.id = communityCommentAnchor(comment.id);
  if (comment.deleted) {
    item.querySelector(".byline").hidden = true;
    item.querySelector(".community-comment-tools").hidden = true;
    item.querySelector(".community-text").textContent = "삭제된 댓글입니다.";
    return item;
  }
  renderCommunityAuthor(item, comment.author);
  renderDate(item.querySelector("time"), comment.date);
  const replyToId = comment.replyToId || comment.parentId;
  const replyTo = (saved.communityComments?.[topicId] || []).find((entry) => entry.id === replyToId);
  if (replyTo && !replyTo.deleted) {
    const mention = item.querySelector(".comment-mention");
    mention.hidden = false;
    mention.href = reviewAuthorUrl(replyTo.author);
    mention.textContent = "@" + displayProfile(replyTo.author).name;
  }
  const body = item.querySelector(".community-text");
  body.textContent = comment.body;
  body.hidden = !comment.body;
  const photos = item.querySelector(".community-comment-photos");
  photos.hidden = comment.photos.length === 0;
  photos.replaceChildren(...comment.photos.map((src, index) => {
    const { frame } = createClubPhoto(src);
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `댓글 사진 ${index + 1} 크게 보기`);
    button.addEventListener("click", () => showPhoto(comment.photos, index, "댓글 사진"));
    button.append(frame);
    return button;
  }));
  bindCommunityHeart(item.querySelector(".heart-control"), topicId, comment.id);
  item.querySelector(".community-comment-reply").addEventListener("click", () => openCommunityComment(topicId, null, comment.id));
  if (comment.author === activeAccount) {
    item.querySelector(".community-comment-edit").hidden = false;
    item.querySelector(".community-comment-delete").hidden = false;
    item.querySelector(".community-comment-edit").addEventListener("click", () => openCommunityComment(topicId, comment));
    item.querySelector(".community-comment-delete").addEventListener("click", () => confirmCommunityCommentDeletion(topicId, comment.id));
  }
  return item;
}


function createCommunityTopicCard(topic, deadline, now, profile) {
  const card = byId("community-topic-template").content.firstElementChild.cloneNode(true);
  card.id = "community-topic-" + topic.id;
  renderCommunityAuthor(card, topic.author, profile);
  card.querySelector("h3").textContent = topic.title;
  card.querySelector(".community-text").textContent = topic.body;
  renderDate(card.querySelector("time"), topic.date);
  const period = card.querySelector(".community-period");
  const isActive = deadline > now;
  period.toggleAttribute("data-active", isActive);
  if (isActive) {
    const end = document.createElement("time");
    const endDate = new Date(deadline);
    end.dateTime = endDate.toISOString();
    end.textContent = communityDeadlineFormat.format(endDate);
    period.append("진행 중 · ", end, "까지");
  } else {
    period.textContent = "게시 기간 종료 · 댓글과 사진 작성 가능";
  }
  return card;
}

function readFeedCommunityRanking() {
  try {
    const value = JSON.parse(localStorage.getItem(feedCommunityRankingKey));
    if (Number.isFinite(value?.updatedAt) && value.updatedAt <= Date.now()
      && Array.isArray(value.topicIds)) return value;
  } catch {
    // Browsers can block access to local storage.
  }
  return { updatedAt: 0, topicIds: [] };
}

function rankFeedCommunityTopics(entries) {
  return entries.sort((left, right) => right.score - left.score || right.deadline - left.deadline);
}

async function readActiveCommunityEngagement(now) {
  const cutoff = new Date(now - communityTopicDuration).toISOString();
  const rows = await cloudRows("sushi_content", "key,owner_id,created_at,payload,author:sushi_members(display_name,photo,approved)", "key",
    (query) => query.eq("kind", "topic").gt("created_at", cutoff));
  const entries = new Map();
  for (const row of rows) {
    const date = row.payload.date || row.created_at;
    const deadline = Date.parse(date) + communityTopicDuration;
    if (!(deadline > now)) continue;
    const topic = { ...row.payload, id: scopedId(row.key), author: row.owner_id, date };
    const profile = row.author && { name: row.author.display_name, photo: row.author.photo, approved: row.author.approved };
    entries.set(row.key, { topic, profile, deadline, count: 0, score: 0 });
  }
  const keys = [...entries.keys()];
  for (let offset = 0; offset < keys.length; offset += 100) {
    const comments = await cloudRows("sushi_content", "parent_key,hearts:sushi_topic_comment_hearts(count)", "key",
      (query) => query.eq("kind", "topic_comment").in("parent_key", keys.slice(offset, offset + 100))
        .or("payload->>deleted.is.null,payload->>deleted.neq.true"));
    for (const comment of comments) {
      const entry = entries.get(comment.parent_key);
      entry.count++;
      entry.score += 1 + (comment.hearts?.[0]?.count ?? 0);
    }
  }
  return rankFeedCommunityTopics([...entries.values()]);
}

async function refreshFeedCommunityRanking() {
  if (isCommunityPage || document.hidden || !accountAccessAvailable || !browserCanView()) return;
  clearTimeout(feedCommunityRankingTimer);
  const now = Date.now();
  const stored = readFeedCommunityRanking();
  if (stored.updatedAt > feedCommunityRanking.updatedAt) {
    feedCommunityRanking = stored;
    renderFeedCommunityTopic();
  }
  const previousAttempt = Math.max(lastFeedCommunityRankingAttempt, feedCommunityRanking.updatedAt);
  const remaining = previousAttempt + feedCommunityRankingInterval - now;
  if (remaining > 0) {
    feedCommunityRankingTimer = setTimeout(refreshFeedCommunityRanking, remaining);
    return;
  }
  lastFeedCommunityRankingAttempt = now;
  feedCommunityRankingTimer = setTimeout(refreshFeedCommunityRanking, feedCommunityRankingInterval);
  try {
    const entries = await readActiveCommunityEngagement(now);
    if (!browserCanView()) return;
    feedCommunitySnapshot = { state: saved, entries };
    feedCommunityRanking = { updatedAt: now, topicIds: entries.map(({ topic }) => topic.id) };
    try {
      localStorage.setItem(feedCommunityRankingKey, JSON.stringify(feedCommunityRanking));
    } catch {
      // Keep the ranking in memory when local storage is unavailable.
    }
    if (!isCommunityPage) renderFeedCommunityTopic();
  } catch {
    // Keep the previous ranking when the refresh fails.
  }
}

function renderFeedCommunityTopic() {
  const slot = byId("feed-community-topic");
  clearTimeout(feedCommunityTimer);
  const now = Date.now();
  const active = new Map();
  if (!isCommunityPage && browserCanView()) {
    const entries = feedCommunitySnapshot?.state === saved ? feedCommunitySnapshot.entries :
      communityTopics(saved).map((topic) => ({
        topic, deadline: Date.parse(topic.date) + communityTopicDuration,
        count: communityCommentCount(saved.communityComments?.[topic.id] || []),
        score: communityTopicScore(topic, saved),
      }));
    for (const entry of entries) {
      if (entry.deadline > now) active.set(entry.topic.id, entry);
    }
  }
  const rankedId = feedCommunityRanking.topicIds.find((id) => active.has(id));
  const featured = active.get(rankedId) || rankFeedCommunityTopics([...active.values()])[0];
  slot.hidden = !featured;
  if (!featured) {
    displayedFeedTopic = null;
    slot.replaceChildren();
    return;
  }

  const { topic, deadline, count, profile } = featured;
  feedCommunityTimer = setTimeout(renderFeedCommunityTopic, Math.max(0, deadline - Date.now()));
  const displayKey = JSON.stringify([topic, deadline, count, profile || saved.members?.[topic.author]]);
  if (displayKey === displayedFeedTopic) return;
  displayedFeedTopic = displayKey;
  const card = createCommunityTopicCard(topic, deadline, now, profile);
  const destination = card.id;
  card.removeAttribute("id");
  const label = document.createElement("p");
  label.className = "small-label feed-community-label";
  label.textContent = "요즘 커뮤니티에서 핫한 글";
  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = "🔥";
  label.append(" ", icon);
  card.prepend(label);
  card.querySelector(".community-card-actions").remove();
  const link = document.createElement("a");
  link.className = "feed-community-comments";
  link.href = "./?tab=community#" + encodeURIComponent(destination);
  link.textContent = `댓글 ${count.toLocaleString("ko-KR")}개`;
  link.setAttribute("aria-label", `${topic.title} 댓글 ${count.toLocaleString("ko-KR")}개 보기`);
  card.querySelector(".community-discussion").replaceWith(link);
  slot.replaceChildren(card);
}

function communityCommentCount(comments) {
  return comments.filter((comment) => !comment.deleted).length;
}

function renderCommunity(openTopicId) {
  const current = byId("community-active-topics");
  const archive = byId("community-archive");
  const previousLatestId = current.firstElementChild?.id;
  const expanded = new Set([...byId("community").querySelectorAll("details[open]")].map((element) => element.closest("article").id));
  const topics = communityTopics(saved);
  const activeTopics = [];
  const pastTopics = [];
  const now = Date.now();
  nextCommunityDeadline = Infinity;
  for (const topic of topics) {
    const deadline = Date.parse(topic.date) + communityTopicDuration;
    const entry = { topic, deadline };
    if (deadline > now) {
      activeTopics.push(entry);
      nextCommunityDeadline = Math.min(nextCommunityDeadline, deadline);
    } else {
      pastTopics.push(entry);
    }
  }
  for (const section of [activeTopics, pastTopics]) {
    section.sort((a, b) => communityTopicScore(b.topic, saved) - communityTopicScore(a.topic, saved));
  }
  const firstActiveId = activeTopics[0]?.topic.id;

  function createTopicCard({ topic, deadline }) {
    const card = createCommunityTopicCard(topic, deadline, now);
    const comments = saved.communityComments?.[topic.id] || [];
    const discussion = card.querySelector("details");
    discussion.open = openTopicId === topic.id || expanded.has(card.id)
      || (topic.id === firstActiveId && card.id !== previousLatestId);
    const count = communityCommentCount(comments);
    const hearts = communityTopicScore(topic, saved) - count;
    const summary = `댓글 ${count.toLocaleString("ko-KR")}개`;
    discussion.querySelector("summary").textContent = hearts ? `${summary} · 하트 ${hearts.toLocaleString("ko-KR")}개` : summary;
    discussion.querySelector(".community-empty").hidden = count > 0;
    discussion.querySelector(".community-comments").replaceChildren(...orderCommunityComments(comments).map(({ comment, replies }) => {
      const item = renderCommunityComment(comment, topic.id);
      const list = item.querySelector(".community-replies");
      list.hidden = replies.length === 0;
      list.append(...replies.map((reply) => renderCommunityComment(reply, topic.id)));
      return item;
    }));
    card.querySelector(".community-reply").addEventListener("click", () => openCommunityComment(topic.id));
    if (canEditCommunityTopic(topic)) {
      const edit = card.querySelector(".community-edit");
      edit.hidden = false;
      edit.addEventListener("click", () => openCommunityTopicForm(topic));
      const remove = card.querySelector(".community-delete");
      remove.hidden = false;
      remove.addEventListener("click", () => confirmCommunityTopicDeletion(topic.id));
    }
    return card;
  }

  current.replaceChildren(...activeTopics.map(createTopicCard));
  byId("community-active-empty").hidden = activeTopics.length > 0;
  archive.hidden = pastTopics.length === 0;
  byId("community-past-topics").replaceChildren(...pastTopics.map(createTopicCard));
  clearTimeout(communityRefreshTimer);
  if (nextCommunityDeadline !== Infinity) {
    const delay = Math.min(communityTopicDuration, nextCommunityDeadline - Date.now());
    communityRefreshTimer = setTimeout(renderCommunity, Math.max(0, delay));
  }
}

function openCommunityTopicForm(topic = null) {
  if (topic && !canEditCommunityTopic(topic)) return;
  if (!activeAccount) {
    openAccountDialog({ createCommunityTopic: true });
    return;
  }
  const form = byId("community-topic-form");
  const dialog = byId("community-topic-dialog");
  const heading = byId("community-topic-title");
  const name = byId("community-topic-name");
  editingCommunityTopic = topic;
  form.reset();
  name.value = topic?.title || "";
  byId("community-topic-body").value = topic?.body || "";
  heading.textContent = topic ? "주제 수정" : "주제 등록";
  dialog.querySelector("[data-close]").setAttribute("aria-label", heading.textContent + " 닫기");
  form.querySelector("[type=submit]").textContent = topic ? "수정 저장" : "주제 올리기";
  form.querySelector(".community-error").textContent = "";
  dialog.showModal();
  name.focus();
}

function openCommunityComment(topicId, comment = null, replyToId = null) {
  const topic = communityTopics(saved).find(({ id }) => id === topicId);
  if (!topic || (comment && (comment.deleted || comment.author !== activeAccount))) return;
  const replyTo = (saved.communityComments?.[topicId] || []).find((entry) => entry.id === replyToId && !entry.deleted);
  if (replyToId && !replyTo) return;
  if (!comment && !replyTo) byId("community-topic-" + topicId)?.querySelector(".community-reply").focus();
  if (!activeAccount) {
    openAccountDialog({ communityTopicId: topicId, communityReplyToId: replyToId });
    return;
  }
  const form = byId("community-comment-form");
  const dialog = byId("community-comment-dialog");
  const heading = byId("community-comment-title");
  const body = byId("community-comment-body");
  editingCommunityComment = comment;
  form.reset();
  form.dataset.topicId = topicId;
  form.dataset.replyToId = replyToId || "";
  body.value = comment?.body || "";
  heading.textContent = comment ? "댓글 수정" : replyTo ? "답글 달기" : "참여하기";
  const context = byId("community-comment-reply-context");
  context.hidden = !replyTo;
  context.textContent = replyTo ? displayProfile(replyTo.author).name + "님에게 답글" : "";
  dialog.querySelector("[data-close]").setAttribute("aria-label", heading.textContent + " 창 닫기");
  form.querySelector("[type=submit]").textContent = comment ? "수정 저장" : replyTo ? "답글 올리기" : "댓글 올리기";
  form.querySelector(".community-error").textContent = "";
  byId("community-comment-topic").textContent = topic.title;
  communityCommentPhotos.reset(comment?.photos);
  dialog.showModal();
  body.focus();
}

function setupCommunity() {
  const topicDialog = byId("community-topic-dialog");
  const topicForm = byId("community-topic-form");
  const topicName = byId("community-topic-name");
  const topicError = topicForm.querySelector(".community-error");
  byId("new-community-topic").addEventListener("click", () => openCommunityTopicForm());
  window.addEventListener("hashchange", focusLinkedCommunityDiscussion);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (!isCommunityPage) {
      renderFeedCommunityTopic();
      return;
    }
    if (Date.now() >= nextCommunityDeadline) renderCommunity();
    refreshCommunityHearts();
  });
  topicForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeAccount) return;
    const title = topicName.value.trim();
    const body = byId("community-topic-body").value.trim();
    if (!title || !body) {
      topicError.textContent = "제목과 설명을 입력해 주세요.";
      return;
    }
    const previous = editingCommunityTopic;
    const author = activeAccount;
    const topicId = previous?.id || crypto.randomUUID();
    let staleTopic = false;
    try {
      await saveChanges((state) => {
        const topics = state.communityTopics || [];
        if (!previous) {
          const topic = { id: topicId, author, title, body, date: new Date().toISOString() };
          return { ...state, communityTopics: [topic, ...topics] };
        }
        const current = topics.find(({ id }) => id === topicId);
        if (!current || !canEditCommunityTopic(current) || current.title !== previous.title || current.body !== previous.body) {
          staleTopic = true;
          throw new Error("Topic changed");
        }
        return {
          ...state,
          communityTopics: topics.map((topic) => topic === current ? { ...topic, title, body } : topic),
        };
      });
    } catch {
      topicError.textContent = staleTopic
        ? "발제가 변경됐어요. 수정 창을 닫고 다시 열어 주세요."
        : "주제를 저장하지 못했어요. 다시 시도해 주세요.";
      return;
    }
    topicDialog.close();
    renderCommunity(previous ? undefined : topicId);
    byId("community-topic-" + topicId).querySelector(previous ? ".community-edit" : "h3").focus();
    announce.textContent = previous ? "주제를 수정했어요." : "주제를 올렸어요.";
  });

  const dialog = byId("community-comment-dialog");
  const form = byId("community-comment-form");
  const bodyField = byId("community-comment-body");
  const input = byId("community-comment-photos");
  communityCommentPhotos = createPhotoAttachments(form, maxReviewPhotos);
  const submit = form.querySelector("[type=submit]");
  const close = dialog.querySelector("[data-close]");
  const error = form.querySelector(".community-error");

  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    error.textContent = "";
    if (!files.every(isSupportedPhoto)) {
      error.textContent = unsupportedPhotoMessage;
      return;
    }
    if (files.length + communityCommentPhotos.count > maxReviewPhotos) {
      error.textContent = `사진은 최대 ${maxReviewPhotos}장까지 첨부할 수 있어요.`;
      return;
    }
    communityCommentPhotos.add(files);
    if (input.disabled) submit.focus();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    editingCommunityComment = null;
    form.reset();
    communityCommentPhotos.reset();
    error.textContent = "";
  });
  dialog.addEventListener("cancel", (event) => {
    if (submit.disabled) event.preventDefault();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeAccount || submit.disabled) return;
    const author = activeAccount;
    const topicId = form.dataset.topicId;
    const replyToId = form.dataset.replyToId;
    const body = bodyField.value.trim();
    const previous = editingCommunityComment;
    if (!body && !communityCommentPhotos.count) {
      error.textContent = "댓글을 입력하거나 사진을 첨부해 주세요.";
      return;
    }
    error.textContent = "";
    close.disabled = submit.disabled = true;
    bodyField.readOnly = true;
    communityCommentPhotos.setBusy(true);
    submit.textContent = previous ? "저장하는 중" : "올리는 중";
    let comment;
    let staleComment = false;
    try {
      const photos = await communityCommentPhotos.encode();
      comment = previous ? { ...previous, body, photos } : { id: crypto.randomUUID(), author, date: new Date().toISOString(), body, photos };
      await saveChanges((state) => {
        const topic = communityTopics(state).find(({ id }) => id === topicId);
        if (!topic) throw new Error("Topic no longer exists");
        const comments = state.communityComments?.[topicId] || [];
        if (previous) {
          const current = comments.find(({ id }) => id === previous.id);
          if (!current || current.deleted || current.author !== author || JSON.stringify(current) !== JSON.stringify(previous)) {
            staleComment = true;
            throw new Error("Comment changed");
          }
        }
        if (!previous && replyToId) {
          const replyTo = comments.find((entry) => entry.id === replyToId && !entry.deleted);
          if (!replyTo) {
            staleComment = true;
            throw new Error("Reply target changed");
          }
          comment.parentId = replyTo.parentId || replyTo.id;
          comment.replyToId = replyTo.id;
        }
        const nextComments = previous ? comments.map((entry) => entry.id === previous.id ? comment : entry) : [...comments, comment];
        const updated = {
          ...state,
          communityComments: {
            ...state.communityComments,
            [topicId]: nextComments,
          },
        };
        if (previous) return updated;
        return recordThreadNotification(updated, {
          recipient: topic.author, actor: comment.author, source: "community", kind: "comment",
          threadId: topicId, commentId: comment.id, date: comment.date,
        });
      });
    } catch {
      if (staleComment) error.textContent = "댓글이 변경됐어요. 수정 창을 닫고 다시 열어 주세요.";
      else if (comment) error.textContent = "댓글을 저장하지 못했어요. 사진 수를 줄이거나 다시 시도해 주세요.";
      else error.textContent = "사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.";
      return;
    } finally {
      close.disabled = submit.disabled = false;
      bodyField.readOnly = false;
      communityCommentPhotos.setBusy(false);
      submit.textContent = previous ? "수정 저장" : replyToId ? "답글 올리기" : "댓글 올리기";
    }
    dialog.close();
    renderCommunity(topicId);
    const item = byId(communityCommentAnchor(comment.id));
    (previous ? item.querySelector(".community-comment-edit") : item).focus();
    announce.textContent = previous ? "댓글을 수정했어요." : replyToId ? "답글을 올렸어요." : "댓글을 올렸어요.";
  });
}
