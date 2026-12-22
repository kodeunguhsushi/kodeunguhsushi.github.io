const notificationRelativeTime = new Intl.RelativeTimeFormat("ko-KR");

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
  const reviews = new Map(state.posts.map((review) => [review.id, review]));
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
        thumbnail: comment.photos?.[0],
      }];
    }
    const review = reviews.get(threadId);
    if (!review || review.author !== activeAccount) return [];
    const title = reviewRestaurantName(review);
    const thumbnail = review.photos?.[0];
    if (kind === "heart") {
      return reviewLikes(state, threadId).includes(actor) ? [{ ...record, title, thumbnail, url: reviewPageUrl(threadId) }] : [];
    }
    const comment = savedReviewComments(state, threadId).find(({ id }) => id === commentId);
    if (!comment || comment.deleted) return [];
    return [{ ...record, title, thumbnail, url: reviewCommentUrl(threadId, commentId), preview: comment.text }];
  });
}

function groupNotificationEntries(entries) {
  const rows = [];
  const hearts = new Map();
  for (const entry of entries) {
    const key = entry.kind === "heart" ? entry.threadId : null;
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
    item.querySelector(".notification-action").textContent = entry.kind === "heart"
      ? "이 후기에 하트를 눌렀어요."
      : "이 댓글을 남겼어요.";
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
      const placeholder = thumbnail.firstElementChild;
      const image = document.createElement("img");
      image.alt = "";
      image.loading = "lazy";
      image.addEventListener("error", () => {
        image.remove();
        placeholder.removeAttribute("hidden");
      }, { once: true });
      setClubImage(image, entry.thumbnail);
      placeholder.setAttribute("hidden", "");
      thumbnail.append(image);
    }
    renderNotificationTime(item.querySelector("time"), entry.date, now);
    return item;
  }));
}
