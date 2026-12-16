const sampleCommunityTopic = {
  id: "sample-chicken",
  author: "crew",
  title: "치킨을 추천해 주세요",
  body: "여러분이 자주 가는 치킨집은 어디인가요? 가게 이름과 좋아하는 메뉴를 댓글로 알려 주세요. 찍어 둔 사진이 있다면 함께 올려 주세요!",
};

function communityTopics(state) {
  return [...(state.communityTopics || []), sampleCommunityTopic];
}

function setCommunityDate(element, date) {
  element.hidden = !date;
  if (date) {
    element.dateTime = date;
    element.textContent = formatter.format(new Date(date));
  }
}

function renderCommunityComment(comment) {
  const item = byId("community-comment-template").content.firstElementChild.cloneNode(true);
  const profile = displayProfile(comment.author);
  item.id = "community-comment-" + comment.id;
  avatar(item.querySelector(".avatar"), profile, "mini");
  item.querySelector("strong").textContent = profile.name;
  setCommunityDate(item.querySelector("time"), comment.date);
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
  byId("new-community-topic").hidden = !canManageMembers();
  const latest = byId("community-latest-topic");
  const archive = byId("community-archive");
  const previousLatestId = latest.firstElementChild?.id;
  const [currentTopic, ...pastTopics] = communityTopics(saved);
  const currentId = "community-topic-" + currentTopic.id;
  const latestChanged = previousLatestId !== currentId;
  const expanded = new Set([...byId("community").querySelectorAll("details[open]")].map((element) => element.closest("article").id));
  if (latestChanged) expanded.delete(previousLatestId);

  function createTopicCard(topic) {
    const card = byId("community-topic-template").content.firstElementChild.cloneNode(true);
    card.id = "community-topic-" + topic.id;
    const profile = displayProfile(topic.author);
    avatar(card.querySelector(".avatar"), profile, "mini");
    card.querySelector(".community-author").textContent = topic === sampleCommunityTopic ? "운영진" : profile.name;
    card.querySelector("h3").textContent = topic.title;
    card.querySelector(".community-text").textContent = topic.body;
    setCommunityDate(card.querySelector("time"), topic.date);
    const comments = saved.communityComments?.[topic.id] || [];
    const discussion = card.querySelector("details");
    discussion.open = openTopicId === topic.id || expanded.has(card.id) || (latestChanged && card.id === currentId);
    discussion.querySelector("summary").textContent = `댓글 ${comments.length.toLocaleString("ko-KR")}개`;
    discussion.querySelector(".community-empty").hidden = comments.length > 0;
    discussion.querySelector(".community-comments").replaceChildren(...comments.map(renderCommunityComment));
    card.querySelector(".community-reply").addEventListener("click", () => openCommunityComment(topic.id));
    return card;
  }

  latest.replaceChildren(createTopicCard(currentTopic));
  archive.hidden = pastTopics.length === 0;
  byId("community-past-topics").replaceChildren(...pastTopics.map(createTopicCard));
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
  byId("new-community-topic").addEventListener("click", () => {
    if (!canManageMembers()) return;
    topicForm.reset();
    topicError.textContent = "";
    topicDialog.showModal();
    topicName.focus();
  });
  topicForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!canManageMembers()) return;
    const title = topicName.value.trim();
    const body = byId("community-topic-body").value.trim();
    if (!title || !body) {
      topicError.textContent = "제목과 설명을 입력해 주세요.";
      return;
    }
    const topic = { id: crypto.randomUUID(), author: activeAccount, title, body, date: new Date().toISOString() };
    try {
      saveChanges((state) => ({ ...state, communityTopics: [topic, ...(state.communityTopics || [])] }));
    } catch {
      topicError.textContent = "주제를 저장하지 못했어요. 다시 시도해 주세요.";
      return;
    }
    topicDialog.close();
    renderCommunity(topic.id);
    byId("community-topic-" + topic.id).querySelector("h3").focus();
    announce.textContent = "주제를 올렸어요.";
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
        if (!communityTopics(state).some(({ id }) => id === topicId)) throw new Error("Topic no longer exists");
        return {
          ...state,
          communityComments: {
            ...state.communityComments,
            [topicId]: [...(state.communityComments?.[topicId] || []), comment],
          },
        };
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
    byId("community-comment-" + comment.id).focus();
    announce.textContent = "댓글을 올렸어요.";
  });

  renderAttachments();
}
