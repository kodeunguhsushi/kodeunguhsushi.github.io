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

function communityTopics(state) {
  return [...(state.communityTopics || []), sampleCommunityTopic];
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

function renderCommunityComment(comment) {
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
    } else if (topic === sampleCommunityTopic && topics.length === 1) {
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
    card.querySelector(".community-author").textContent = topic === sampleCommunityTopic ? "운영진" : profile.name;
    card.querySelector("h3").textContent = topic.title;
    card.querySelector(".community-text").textContent = topic.body;
    renderDate(card.querySelector("time"), topic.date);
    const period = card.querySelector(".community-period");
    const isActive = deadline > now;
    period.toggleAttribute("data-active", isActive);
    if (topic === sampleCommunityTopic) {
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
    discussion.querySelector(".community-comments").replaceChildren(...comments.map(renderCommunityComment));
    card.querySelector(".community-reply").addEventListener("click", () => openCommunityComment(topic.id));
    if (topic !== sampleCommunityTopic && topic.author === activeAccount) {
      const edit = card.querySelector(".community-edit");
      edit.hidden = false;
      edit.addEventListener("click", () => openCommunityTopicForm(topic));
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
  if (topic && (topic === sampleCommunityTopic || topic.author !== activeAccount)) return;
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

function openCommunityComment(topicId) {
  const topic = communityTopics(saved).find(({ id }) => id === topicId);
  if (!topic) return;
  const card = byId("community-topic-" + topicId);
  card.querySelector(".community-reply").focus();
  if (!activeAccount) {
    openAccountDialog({ communityTopicId: topicId });
    return;
  }
  const form = byId("community-comment-form");
  form.dataset.topicId = topicId;
  byId("community-comment-topic").textContent = topic.title;
  byId("community-comment-dialog").showModal();
  byId("community-comment-body").focus();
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
        const current = topics.find(({ id }) => id === topicId);
        if (!current || current.author !== author || current.title !== previous.title || current.body !== previous.body) {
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
  const count = byId("community-photo-count");
  const previews = form.querySelector(".review-photo-previews");
  const submit = form.querySelector("[type=submit]");
  const close = dialog.querySelector("[data-close]");
  const error = form.querySelector(".community-error");
  const attachments = [];

  function renderAttachments() {
    count.textContent = `${attachments.length}/${maxReviewPhotos}`;
    input.disabled = attachments.length >= maxReviewPhotos;
    previews.hidden = attachments.length === 0;
    previews.replaceChildren(...attachments.map(({ url }, index) => {
      const item = document.createElement("li");
      const image = document.createElement("img");
      image.src = url;
      image.alt = `첨부 사진 ${index + 1}`;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "×";
      remove.setAttribute("aria-label", `첨부 사진 ${index + 1} 빼기`);
      remove.addEventListener("click", () => {
        URL.revokeObjectURL(attachments.splice(index, 1)[0].url);
        renderAttachments();
        (previews.children[index]?.querySelector("button") || input).focus();
      });
      item.append(image, remove);
      return item;
    }));
  }

  input.addEventListener("change", () => {
    const files = [...input.files];
    input.value = "";
    error.textContent = "";
    if (!files.every(isSupportedPhoto)) {
      error.textContent = unsupportedPhotoMessage;
      return;
    }
    if (files.length + attachments.length > maxReviewPhotos) {
      error.textContent = `사진은 최대 ${maxReviewPhotos}장까지 첨부할 수 있어요.`;
      return;
    }
    for (const file of files) attachments.push({ file, url: URL.createObjectURL(file) });
    renderAttachments();
    if (input.disabled) submit.focus();
  });

  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    for (const { url } of attachments.splice(0)) URL.revokeObjectURL(url);
    form.reset();
    error.textContent = "";
    renderAttachments();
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
    if (!body && !attachments.length) {
      error.textContent = "댓글을 입력하거나 사진을 첨부해 주세요.";
      return;
    }
    error.textContent = "";
    close.disabled = submit.disabled = true;
    bodyField.readOnly = input.disabled = previews.inert = true;
    submit.textContent = "올리는 중";
    const photos = [];
    let comment;
    try {
      for (const { file } of attachments) photos.push(await makePhoto(file));
      comment = { id: crypto.randomUUID(), author, date: new Date().toISOString(), body, photos };
      saveChanges((state) => {
        const topic = communityTopics(state).find(({ id }) => id === topicId);
        if (!topic) throw new Error("Topic no longer exists");
        const updated = {
          ...state,
          communityComments: {
            ...state.communityComments,
            [topicId]: [...(state.communityComments?.[topicId] || []), comment],
          },
        };
        return recordThreadNotification(updated, {
          recipient: topic.author, actor: comment.author, source: "community", kind: "comment",
          threadId: topicId, commentId: comment.id, date: comment.date,
        });
      });
    } catch {
      error.textContent = comment
        ? "댓글을 저장하지 못했어요. 사진 수를 줄이거나 다시 시도해 주세요."
        : "사진을 읽지 못했어요. 다른 사진으로 다시 시도해 주세요.";
      return;
    } finally {
      close.disabled = submit.disabled = false;
      bodyField.readOnly = previews.inert = false;
      input.disabled = attachments.length >= maxReviewPhotos;
      submit.textContent = "댓글 올리기";
    }
    dialog.close();
    renderCommunity(topicId);
    byId(communityCommentAnchor(comment.id)).focus();
    announce.textContent = "댓글을 올렸어요.";
  });

  renderAttachments();
}
