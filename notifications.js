const notificationRelativeTime = new Intl.RelativeTimeFormat("ko-KR");

function notificationEntries(state) {
  if (!activeAccount) return [];
  const records = state.activityNotifications?.[activeAccount] || [];
  if (!records.length) return [];
  const reviews = new Map(state.posts.map((review) => [review.id, review]));
  const topics = new Map(communityTopics(state).map((topic) => [topic.id, topic]));
  return records.flatMap((record) => {
    const { source, threadId, kind, commentId } = record;
    const inCommunity = source === "community";
    const thread = inCommunity ? topics.get(threadId) : reviews.get(threadId);
    if (!thread) return [];
    const title = inCommunity ? thread.title : reviewRestaurantName(thread);
    const thumbnail = thread.photos?.[0];
    if (!commentId) return [{ ...record, title, thumbnail, url: reviewPageUrl(threadId) }];

    const comments = inCommunity ? state.communityComments?.[threadId] || [] : savedReviewComments(state, threadId);
    const comment = comments.find(({ id }) => id === commentId);
    if (!comment || comment.deleted) return [];
    const isReply = Boolean(comment.replyToId || comment.parentId);
    return [{
      ...record, title, isReply,
      url: inCommunity ? communityCommentUrl(commentId) : reviewCommentUrl(threadId, commentId),
      preview: inCommunity ? comment.body || (comment.photos?.length ? `사진 ${comment.photos.length}장` : "") : comment.text,
      thumbnail: comment.photos?.[0] || thumbnail,
    }];
  });
}

function notificationAction(entry) {
  if (entry.kind === "heart") {
    const target = entry.isReply ? "답글" : entry.commentId ? "댓글" : "후기";
    return `이 ${target}에 하트를 눌렀어요.`;
  }
  return entry.isReply ? "이 답글을 남겼어요." : "이 댓글을 남겼어요.";
}

function groupNotificationEntries(entries) {
  const rows = [];
  const hearts = new Map();
  for (const entry of entries) {
    const key = entry.kind === "heart" ? JSON.stringify([entry.source, entry.threadId, entry.commentId]) : null;
    const matching = hearts.get(key);
    if (matching) {
      matching.push(entry);
    } else {
      const row = [entry];
      rows.push(row);
      if (key !== null) hearts.set(key, row);
    }
  }
  return rows;
}

function renderNotificationTime(element, date, now) {
  renderDate(element, date);
  if (element.hidden) return;
  element.title = element.textContent;
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60000));
  if (!minutes) {
    element.textContent = "방금";
  } else if (minutes < 60) {
    element.textContent = notificationRelativeTime.format(-minutes, "minute");
  } else if (minutes < 1440) {
    element.textContent = notificationRelativeTime.format(-Math.floor(minutes / 60), "hour");
  } else if (minutes < 10080) {
    element.textContent = notificationRelativeTime.format(-Math.floor(minutes / 1440), "day");
  }
}

function renderNotificationBadge(entries) {
  const count = entries.filter((entry) => !entry.read).length;
  const badge = byId("notification-badge");
  badge.hidden = count === 0;
  badge.textContent = count > 99 ? "99+" : String(count);
  byId("bottom-notifications").setAttribute("aria-label", count ? `알림, 읽지 않은 알림 ${count}개` : "알림");
}

async function readActivityNotifications(ids, item) {
  const account = activeAccount;
  if (!account) return;
  try {
    saved = await updateSharedContent((state) => {
      const entries = state.activityNotifications?.[account] || [];
      const updated = entries.map((entry) => ids.has(entry.id) ? { ...entry, read: true } : entry);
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
  const now = Date.now();
  byId("notification-list").replaceChildren(...groupNotificationEntries(entries).map((group) => {
    const [entry] = group;
    const item = byId("notification-template").content.firstElementChild.cloneNode(true);
    const link = item.querySelector("a");
    link.href = entry.url;
    const unread = new Set(group.filter(({ read }) => !read).map(({ id }) => id));
    if (unread.size) {
      item.setAttribute("data-unread", "");
      link.addEventListener("click", async (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        await readActivityNotifications(unread, item);
        location.href = link.href;
      });
    }
    const profiles = group.slice(0, 2).map(({ actor }) => displayProfile(actor));
    const names = profiles.map(({ name }) => name + "님").join(", ");
    const remaining = group.length - profiles.length;
    item.querySelector(".notification-actor").textContent = remaining ? `${names} 외 ${remaining}명` : names;
    item.querySelector(".notification-action").textContent = notificationAction(entry);
    const avatars = item.querySelector(".notification-avatars");
    for (const profile of profiles) {
      const portrait = document.createElement("span");
      avatar(portrait, profile);
      avatars.append(portrait);
    }
    item.querySelector(".notification-subject").textContent = entry.title;
    const preview = item.querySelector(".notification-preview");
    preview.textContent = entry.preview || "";
    preview.hidden = !entry.preview;
    if (entry.thumbnail) {
      const thumbnail = item.querySelector(".notification-thumbnail");
      const { frame } = createClubPhoto(entry.thumbnail);
      thumbnail.replaceChildren(frame);
    }
    renderNotificationTime(item.querySelector("time"), entry.date, now);
    return item;
  }));
}
