const sampleCommunityTopic = {
  id: "sample-chicken",
  author: "crew",
  title: "치킨을 추천해 주세요",
  body: "여러분이 자주 가는 치킨집은 어디인가요? 가게 이름과 좋아하는 메뉴를 댓글로 알려 주세요. 찍어 둔 사진이 있다면 함께 올려 주세요!",
};
const communityTopicDuration = 7 * 24 * 60 * 60 * 1000;
const communityDeadlineFormat = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});
let communityRefreshTimer;
let nextCommunityDeadline = Infinity;
let editingCommunityTopic = null;
let editingCommunityComment = null;
const communityCommentAttachments = [];

function getSampleCommunityTopic(state) {
  return { ...sampleCommunityTopic, ...state.communitySampleTopic };
}

function communityTopics(state) {
  const topics = state.communityTopics || [];
  return state.communitySampleTopic === null ? topics : [...topics, getSampleCommunityTopic(state)];
}

function isSampleTopic(topic) {
  return topic.id === sampleCommunityTopic.id;
}

function canEditCommunityTopic(topic) {
  return Boolean(activeAccount) && (isSampleTopic(topic) ? canManageMembers() : topic.author === activeAccount);
}

function showCommunityActionError(message = "") {
  const error = byId("community-action-error");
  error.textContent = message;
  error.hidden = !message;
}

function confirmCommunityTopicDeletion(topicId) {
  showCommunityActionError();
  confirmDeletion("발제 삭제", "이 발제에 달린 댓글과 첨부 사진도 함께 삭제돼요.", () => {
    try {
      saveChanges((state) => {
        const topic = communityTopics(state).find(({ id }) => id === topicId);
        if (!topic || !canEditCommunityTopic(topic)) throw new Error("Topic unavailable");
        const remaining = { ...state, communityComments: withoutEntry(state.communityComments, topicId) };
        if (isSampleTopic(topic)) return { ...remaining, communitySampleTopic: null };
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
  confirmDeletion("댓글 삭제", "댓글과 첨부 사진이 함께 삭제돼요.", () => {
    try {
      saveChanges((state) => {
        const comments = state.communityComments?.[topicId] || [];
        const comment = comments.find(({ id }) => id === commentId);
        if (!activeAccount || !comment || comment.author !== activeAccount) throw new Error("Comment unavailable");
        const remaining = comments.filter(({ id }) => id !== commentId);
        return {
          ...state,
          communityComments: remaining.length
            ? { ...state.communityComments, [topicId]: remaining }
            : withoutEntry(state.communityComments, topicId),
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

function focusLinkedCommunityComment() {
  const comment = document.querySelector(".community-comment:target");
  if (!comment) return;
  comment.closest("details").open = true;
  comment.focus({ preventScroll: true });
  comment.scrollIntoView({ block: "center" });
}

function renderCommunityComment(comment, topicId) {
  const item = byId("community-comment-template").content.firstElementChild.cloneNode(true);
  const profile = displayProfile(comment.author);
  item.id = communityCommentAnchor(comment.id);
  avatar(item.querySelector(".avatar"), profile, "mini");
  item.querySelector("strong").textContent = profile.name;
  renderDate(item.querySelector("time"), comment.date);
  const body = item.querySelector(".community-text");
  body.textContent = comment.body;
  body.hidden = !comment.body;
  const photos = item.querySelector(".community-comment-photos");
  photos.hidden = comment.photos.length === 0;
  photos.replaceChildren(...comment.photos.map((src, index) => {
    const thumbnail = document.createElement("img");
    thumbnail.src = src;
    thumbnail.alt = "";
    thumbnail.loading = "lazy";
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-label", `댓글 사진 ${index + 1} 크게 보기`);
    button.addEventListener("click", () => showPhoto(comment.photos, index, "댓글 사진"));
    button.append(thumbnail);
    return button;
  }));
  if (comment.author === activeAccount) {
    item.querySelector(".community-comment-actions").hidden = false;
    item.querySelector(".community-comment-edit").addEventListener("click", () => openCommunityComment(topicId, comment));
    item.querySelector(".community-comment-delete").addEventListener("click", () => confirmCommunityCommentDeletion(topicId, comment.id));
  }
  return item;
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
    } else if (isSampleTopic(topic) && topics.length === 1) {
      activeTopics.push(entry);
    } else {
      pastTopics.push(entry);
    }
  }
  const firstActiveId = activeTopics[0]?.topic.id;

  function createTopicCard({ topic, deadline }) {
    const card = byId("community-topic-template").content.firstElementChild.cloneNode(true);
    card.id = "community-topic-" + topic.id;
    const profile = displayProfile(topic.author);
    avatar(card.querySelector(".avatar"), profile, "mini");
    card.querySelector(".community-author").textContent = isSampleTopic(topic) ? "운영진" : profile.name;
    card.querySelector("h3").textContent = topic.title;
    card.querySelector(".community-text").textContent = topic.body;
    renderDate(card.querySelector("time"), topic.date);
    const period = card.querySelector(".community-period");
    const isActive = deadline > now;
    period.toggleAttribute("data-active", isActive);
    if (isSampleTopic(topic)) {
      period.textContent = "예시 발제";
    } else if (isActive) {
      const end = document.createElement("time");
      const endDate = new Date(deadline);
      end.dateTime = endDate.toISOString();
      end.textContent = communityDeadlineFormat.format(endDate);
      period.append("진행 중 · ", end, "까지");
    } else {
      period.textContent = "게시 기간 종료 · 댓글과 사진 작성 가능";
    }
    const comments = saved.communityComments?.[topic.id] || [];
    const discussion = card.querySelector("details");
    discussion.open = openTopicId === topic.id || expanded.has(card.id)
      || (topic.id === firstActiveId && card.id !== previousLatestId);
    discussion.querySelector("summary").textContent = `댓글 ${comments.length.toLocaleString("ko-KR")}개`;
    discussion.querySelector(".community-empty").hidden = comments.length > 0;
    discussion.querySelector(".community-comments").replaceChildren(...comments.map((comment) => renderCommunityComment(comment, topic.id)));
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

function clearCommunityCommentAttachments() {
  for (const { file, url } of communityCommentAttachments.splice(0)) {
    if (file) URL.revokeObjectURL(url);
  }
}

function renderCommunityCommentAttachments() {
  const form = byId("community-comment-form");
  const input = byId("community-comment-photos");
  const previews = form.querySelector(".review-photo-previews");
  byId("community-photo-count").textContent = `${communityCommentAttachments.length}/${maxReviewPhotos}`;
  input.disabled = communityCommentAttachments.length >= maxReviewPhotos;
  previews.hidden = communityCommentAttachments.length === 0;
  previews.replaceChildren(...communityCommentAttachments.map(({ url }, index) => {
    const item = document.createElement("li");
    const image = document.createElement("img");
    image.src = url;
    image.alt = `첨부 사진 ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "×";
    remove.setAttribute("aria-label", `첨부 사진 ${index + 1} 빼기`);
    remove.addEventListener("click", () => {
      const [attachment] = communityCommentAttachments.splice(index, 1);
      if (attachment.file) URL.revokeObjectURL(attachment.url);
      renderCommunityCommentAttachments();
      (previews.children[index]?.querySelector("button") || input).focus();
    });
    item.append(image, remove);
    return item;
  }));
}

function openCommunityComment(topicId, comment = null) {
  const topic = communityTopics(saved).find(({ id }) => id === topicId);
  if (!topic || (comment && comment.author !== activeAccount)) return;
  if (!comment) byId("community-topic-" + topicId).querySelector(".community-reply").focus();
  if (!activeAccount) {
    openAccountDialog({ communityTopicId: topicId });
    return;
  }
  const form = byId("community-comment-form");
  const dialog = byId("community-comment-dialog");
  const heading = byId("community-comment-title");
  const body = byId("community-comment-body");
  editingCommunityComment = comment;
  form.reset();
  form.dataset.topicId = topicId;
  body.value = comment?.body || "";
  heading.textContent = comment ? "댓글 수정" : "참여하기";
  dialog.querySelector("[data-close]").setAttribute("aria-label", heading.textContent + " 창 닫기");
  form.querySelector("[type=submit]").textContent = comment ? "수정 저장" : "댓글 올리기";
  form.querySelector(".community-error").textContent = "";
  byId("community-comment-topic").textContent = topic.title;
  clearCommunityCommentAttachments();
  for (const url of comment?.photos || []) communityCommentAttachments.push({ url });
  renderCommunityCommentAttachments();
  dialog.showModal();
  body.focus();
}

function setupCommunity() {
  const topicDialog = byId("community-topic-dialog");
  const topicForm = byId("community-topic-form");
  const topicName = byId("community-topic-name");
  const topicError = topicForm.querySelector(".community-error");
  byId("new-community-topic").addEventListener("click", () => openCommunityTopicForm());
  window.addEventListener("hashchange", focusLinkedCommunityComment);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() >= nextCommunityDeadline) renderCommunity();
  });
  topicForm.addEventListener("submit", (event) => {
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
      saveChanges((state) => {
        const topics = state.communityTopics || [];
        if (!previous) {
          const topic = { id: topicId, author, title, body, date: new Date().toISOString() };
          return { ...state, communityTopics: [topic, ...topics] };
        }
        const sample = isSampleTopic(previous);
        const current = communityTopics(state).find(({ id }) => id === topicId);
        if (!current || !canEditCommunityTopic(current) || current.title !== previous.title || current.body !== previous.body) {
          staleTopic = true;
          throw new Error("Topic changed");
        }
        if (sample) return { ...state, communitySampleTopic: { title, body } };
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
  const previews = form.querySelector(".review-photo-previews");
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
    if (files.length + communityCommentAttachments.length > maxReviewPhotos) {
      error.textContent = `사진은 최대 ${maxReviewPhotos}장까지 첨부할 수 있어요.`;
      return;
    }
    for (const file of files) communityCommentAttachments.push({ file, url: URL.createObjectURL(file) });
    renderCommunityCommentAttachments();
    if (input.disabled) submit.focus();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    clearCommunityCommentAttachments();
    editingCommunityComment = null;
    form.reset();
    error.textContent = "";
    renderCommunityCommentAttachments();
  });
  dialog.addEventListener("cancel", (event) => {
    if (submit.disabled) event.preventDefault();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeAccount || submit.disabled) return;
    const author = activeAccount;
    const topicId = form.dataset.topicId;
    const body = bodyField.value.trim();
    const previous = editingCommunityComment;
    if (!body && !communityCommentAttachments.length) {
      error.textContent = "댓글을 입력하거나 사진을 첨부해 주세요.";
      return;
    }
    error.textContent = "";
    close.disabled = submit.disabled = true;
    bodyField.readOnly = input.disabled = previews.inert = true;
    submit.textContent = previous ? "저장하는 중" : "올리는 중";
    const photos = [];
    let comment;
    let staleComment = false;
    try {
      for (const { file, url } of communityCommentAttachments) photos.push(file ? await makePhoto(file) : url);
      comment = previous ? { ...previous, body, photos } : { id: crypto.randomUUID(), author, date: new Date().toISOString(), body, photos };
      saveChanges((state) => {
        const topic = communityTopics(state).find(({ id }) => id === topicId);
        if (!topic) throw new Error("Topic no longer exists");
        const comments = state.communityComments?.[topicId] || [];
        if (previous) {
          const current = comments.find(({ id }) => id === previous.id);
          if (!current || current.author !== author || JSON.stringify(current) !== JSON.stringify(previous)) {
            staleComment = true;
            throw new Error("Comment changed");
          }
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
      bodyField.readOnly = previews.inert = false;
      input.disabled = communityCommentAttachments.length >= maxReviewPhotos;
      submit.textContent = previous ? "수정 저장" : "댓글 올리기";
    }
    dialog.close();
    renderCommunity(topicId);
    const item = byId(communityCommentAnchor(comment.id));
    (previous ? item.querySelector(".community-comment-edit") : item).focus();
    announce.textContent = previous ? "댓글을 수정했어요." : "댓글을 올렸어요.";
  });

  renderCommunityCommentAttachments();
}
