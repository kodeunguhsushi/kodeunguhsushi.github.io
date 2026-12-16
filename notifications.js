function recordThreadNotification(state, event, removed = false) {
  const { recipient, actor, threadId, kind, source } = event;
  if (!recipient || recipient === actor) return state;

  const records = state.activityNotifications?.[recipient] || [];
  const remaining = kind === "heart"
    ? records.filter((record) => !(record.kind === kind && record.source === source
      && record.threadId === threadId && record.actor === actor))
    : records;
  if (removed && remaining.length === records.length) return state;
  const next = removed ? remaining : [
    { id: crypto.randomUUID(), date: new Date().toISOString(), ...event },
    ...remaining,
  ];
  return { ...state, activityNotifications: { ...state.activityNotifications, [recipient]: next } };
}

function notificationEntries(state) {
  if (!activeAccount) return [];
  const records = state.activityNotifications?.[activeAccount] || [];
  if (!records.length) return [];
  const reviews = new Map([...state.posts, ...catalog].map((review) => [review.id, review]));
  const topics = new Map(communityTopics(state).map((topic) => [topic.id, topic]));
  return records.flatMap((record) => {
    const { source, threadId, kind, commentId, actor } = record;
    if (source === "community") {
      const topic = topics.get(threadId);
      const comment = state.communityComments?.[threadId]?.find(({ id }) => id === commentId);
      if (!topic || topic.author !== activeAccount || !comment || comment.deleted) return [];
      return [{
        ...record,
        title: topic.title,
        url: communityCommentUrl(commentId),
        preview: comment.body || (comment.photos?.length ? `사진 ${comment.photos.length}장` : ""),
      }];
    }
    const review = reviews.get(threadId);
    if (!review || review.author !== activeAccount) return [];
    const title = reviewRestaurantName(review);
    if (kind === "heart") {
      return reviewLikes(state, threadId).includes(actor) ? [{ ...record, title, url: reviewPageUrl(threadId) }] : [];
    }
    const comment = savedReviewComments(state, threadId).find(({ id }) => id === commentId);
    if (!comment || comment.deleted) return [];
    return [{ ...record, title, url: reviewCommentUrl(threadId, commentId), preview: comment.text }];
  });
}

function renderNotificationBadge(entries) {
  const count = entries.filter((entry) => !entry.read).length;
  const badge = byId("notification-badge");
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  byId("bottom-notifications").setAttribute("aria-label", count ? `알림, 읽지 않은 알림 ${count}개` : "알림");
}

function readActivityNotification(id, item) {
  const account = activeAccount;
  if (!account) return;
  try {
    saved = updateSaved((state) => {
      const entries = state.activityNotifications?.[account] || [];
      const updated = entries.map((entry) => entry.id === id ? { ...entry, read: true } : entry);
      return { ...state, activityNotifications: { ...state.activityNotifications, [account]: updated } };
    });
  } catch {
    announce.textContent = "알림을 읽음으로 저장하지 못했어요.";
    return;
  }
  item.removeAttribute("data-unread");
  renderNotificationBadge(notificationEntries(saved));
}

function renderNotificationActivity(state) {
  const entries = notificationEntries(state);
  renderNotificationBadge(entries);
  if (!isNotificationsPage) return;
  byId("notifications-sign-in").hidden = Boolean(activeAccount);
  byId("notifications-empty").hidden = !activeAccount || entries.length > 0;
  byId("notification-list").replaceChildren(...entries.map((entry) => {
    const item = byId("notification-template").content.firstElementChild.cloneNode(true);
    const link = item.querySelector("a");
    link.href = entry.url;
    if (!entry.read) {
      item.setAttribute("data-unread", "");
      link.addEventListener("click", () => readActivityNotification(entry.id, item), { once: true });
    }
    item.querySelector(".notification-icon").classList.add(entry.kind === "heart" ? "heart-icon" : "comment-icon");
    item.querySelector(".notification-actor").textContent = displayProfile(entry.actor).name + "님이";
    item.querySelector(".notification-action").textContent = entry.kind === "heart" ? " 하트를 눌렀어요" : " 댓글을 남겼어요";
    item.querySelector(".notification-subject").textContent = entry.title;
    const preview = item.querySelector(".notification-preview");
    preview.textContent = entry.preview || "";
    preview.hidden = !entry.preview;
    renderDate(item.querySelector("time"), entry.date);
    return item;
  }));
}
