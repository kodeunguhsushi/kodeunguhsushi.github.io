const cloudProjectUrl = "https://hcbsmnjkhaphiznxssst.supabase.co";
const cloudPublishableKey = "sb_publishable_RMC7xiHzVS_7adbYqo1GAA_ztxo3VK6";
const cloudClient = globalThis.supabase?.createClient(
  cloudProjectUrl,
  cloudPublishableKey,
  { auth: { persistSession: true, autoRefreshToken: true } },
);

async function cloudRequest(operation) {
  const { data, error } = await operation;
  if (error) throw error;
  return data;
}

async function downloadClubPhoto(path) {
  const { session } = await cloudRequest(cloudClient.auth.getSession());
  if (!session?.access_token) throw new Error("Photo session unavailable");
  const objectPath = path.split("/").map(encodeURIComponent).join("/");
  const response = await fetch(`${cloudProjectUrl}/storage/v1/object/authenticated/sushi-photos/${objectPath}`, {
    headers: { apikey: cloudPublishableKey, Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Private photo request failed");
  return response.blob();
}

async function cloudDevice() {
  const { session } = await cloudRequest(cloudClient.auth.getSession());
  if (!session) await cloudRequest(cloudClient.auth.signInAnonymously());
  else if (!session.user.is_anonymous) throw new Error("Sign out of the administrator account first");
}

const cloudMembers = {
  async signIn(name, month, day) {
    await cloudDevice();
    return cloudRequest(cloudClient.rpc("sushi_member_login", { p_name: name, p_month: month, p_day: day }));
  },
  async create({ name, photo, month, day }) {
    await cloudDevice();
    return cloudRequest(cloudClient.rpc("sushi_create_member", {
      p_display_name: name, p_photo: photo, p_birth_month: month, p_birth_day: day,
    }));
  },
  async adminSignIn(email, password) {
    await cloudRequest(cloudClient.auth.signInWithPassword({ email, password }));
    await checkBrowserAccess();
  },
  update({ name, photo }) {
    return cloudRequest(cloudClient.rpc("sushi_update_member", { p_display_name: name, p_photo: photo }));
  },
  approve(account) {
    return cloudRequest(cloudClient.rpc("sushi_approve_member", { p_user_id: account }));
  },
  async signOut() {
    const { session } = await cloudRequest(cloudClient.auth.getSession());
    if (session?.user.is_anonymous) await cloudRequest(cloudClient.rpc("sushi_end_member_session"));
    await cloudRequest(cloudClient.auth.signOut({ scope: "local" }));
    await checkBrowserAccess();
  },
};

let sharedState = { posts: [] };
let sharedAccount = null;
let sharedAdmin = false;
let contentRows = new Map();
let receivedCommunityHearts = [];
let sharedWork = Promise.resolve();

function queueSharedWork(work) {
  const result = sharedWork.then(work);
  sharedWork = result.catch(() => {});
  return result;
}

async function cloudRows(table, fields, order, filter = (query) => query) {
  const rows = [];
  for (let offset = 0; ; offset += 500) {
    const query = filter(cloudClient.from(table).select(fields));
    const page = await cloudRequest(query.order(order).range(offset, offset + 499));
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}

async function loadSharedContent(sessionRequest) {
  const [items, profiles, account] = await Promise.all([
    cloudRows("sushi_content", "key,kind,parent_key,owner_id,payload,created_at", "key"),
    cloudRows("sushi_members", "user_id,display_name,photo,approved,created_at", "user_id"),
    sessionRequest.then((session) => session ? cloudRequest(cloudClient.rpc("sushi_current_member")) : null),
  ]);
  return buildSharedContent(items, profiles, account);
}

function buildSharedContent(items, profiles, account) {
  const rows = new Map(items.map((row) => [row.key, row]));
  const members = Object.fromEntries(profiles.map((row) => [row.user_id, {
    name: row.display_name, photo: row.photo, approval: row.approved ? "approved" : "pending", requestedAt: row.created_at,
  }]));
  return { account, rows, state: assembleSharedState(members, rows, account) };
}

async function refreshSharedState(showContent, firstContentRequest) {
  return queueSharedWork(async () => {
    const sessionRequest = cloudRequest(cloudClient.auth.getSession()).then(({ session }) => session);
    const contentRequest = firstContentRequest
      ? Promise.all([firstContentRequest, sessionRequest]).then(([prepared, session]) =>
        prepared && prepared.accessToken === session?.access_token ? prepared.content : loadSharedContent(sessionRequest))
      : loadSharedContent(sessionRequest);

    async function loadDetails() {
      const session = await sessionRequest;
      const requests = [
        cloudRows("sushi_temperatures", "user_id,heart_level", "user_id"),
        session ? cloudRequest(cloudClient.rpc("sushi_my_birthday")) : [],
        session ? cloudRequest(cloudClient.rpc("sushi_is_admin")) : false,
      ];
      if (!showContent) return Promise.all(requests);
      // A failure in profile details must not block a loaded feed.
      return (await Promise.allSettled(requests)).map((result) => result.value);
    }

    const detailsRequest = showContent ? contentRequest.then(({ state, account }) => {
      showContent(state, account);
      return loadDetails();
    }) : loadDetails();
    const heartRequest = contentRequest.then(({ account }) => account
      ? cloudRows("sushi_topic_comment_hearts", "key,comment_key,owner_id,created_at,comment:sushi_content!inner(owner_id)", "key",
        (query) => query.eq("comment.owner_id", account).neq("owner_id", account)).catch(() => null)
      : []);
    const [{ account, rows, state }, [levels, birthday, admin], hearts] = await Promise.all([contentRequest, detailsRequest, heartRequest]);
    receivedCommunityHearts = hearts ?? (account === sharedAccount ? receivedCommunityHearts : []);
    state.activityNotifications = deriveActivityNotifications(rows, account, receivedCommunityHearts);
    if (state.members[account] && birthday?.length) state.members[account].birthday = birthday[0];
    state.profileTemperatureLevels = Object.fromEntries((levels || []).map((row) => [row.user_id, row.heart_level]));
    sharedAccount = account;
    sharedAdmin = admin === true;
    contentRows = rows;
    sharedState = state;
    return sharedState;
  });
}
function scopedId(key) {
  return key.slice(key.indexOf(":") + 1);
}

function appendGrouped(groups, key, entry) {
  (groups[key] ??= []).push(entry);
}

function deriveActivityNotifications(rows, account, communityHeartRows = []) {
  if (!account) return {};
  const entries = [];
  const add = (event, thread, comment, kind, date = event.created_at) => {
    const id = date ? `${event.key}:${date}` : event.key;
    entries.push({
      id, kind, date, source: thread.kind === "topic" ? "community" : "review",
      actor: event.owner_id, threadId: scopedId(thread.key), commentId: comment && scopedId(comment.key),
      read: rows.has(`seen:${account}:${id}`),
    });
  };
  const addCommentHeart = (event, comment) => {
    if (!comment || comment.owner_id !== account || comment.payload.deleted || event.owner_id === account) return;
    const thread = rows.get(comment.parent_key);
    if (thread) add(event, thread, comment, "heart");
  };

  for (const row of rows.values()) {
    if (row.owner_id === account) continue;
    if (row.kind === "review_heart") {
      const review = rows.get(row.parent_key);
      if (review?.owner_id === account) add(row, review, null, "heart");
    } else if (row.kind === "review_comment" || row.kind === "topic_comment") {
      if (row.payload.deleted) continue;
      const thread = rows.get(row.parent_key);
      if (!thread) continue;
      const replyToId = row.payload.replyToId || row.payload.parentId;
      const target = replyToId && rows.get(`${row.kind}:${replyToId}`);
      const repliedToMember = target?.owner_id === account && target.parent_key === row.parent_key && !target.payload.deleted;
      if (thread.owner_id === account || repliedToMember) add(row, thread, row, "comment");
    } else if (row.kind === "comment_heart") {
      addCommentHeart(row, rows.get(row.parent_key));
    }
  }
  for (const heart of communityHeartRows) {
    addCommentHeart({ ...heart, key: `topic_comment_heart:${heart.key}` }, rows.get(heart.comment_key));
  }
  entries.sort((left, right) => (right.date || "").localeCompare(left.date || "") || left.id.localeCompare(right.id));
  return { [account]: entries };
}

function assembleSharedState(members, rows, account, communityHeartRows) {
  const state = {
    members, posts: [], comments: {}, likes: {}, commentLikes: {},
    communityTopics: [], communityComments: {}, registeredReviewCategories: [],
    activityNotifications: deriveActivityNotifications(rows, account, communityHeartRows), profileTemperatureLevels: {},
  };
  const commentsByKey = new Map();
  const sortedRows = [...rows.values()].sort((first, second) => first.created_at.localeCompare(second.created_at));
  for (const row of sortedRows) {
    const entry = { ...row.payload, id: scopedId(row.key), author: row.owner_id, date: row.payload.date || row.created_at };
    switch (row.kind) {
      case "review": state.posts.unshift(entry); break;
      case "topic": state.communityTopics.unshift(entry); break;
      case "review_comment":
        commentsByKey.set(row.key, row);
        appendGrouped(state.comments, scopedId(row.parent_key), entry);
        break;
      case "topic_comment": appendGrouped(state.communityComments, scopedId(row.parent_key), entry); break;
      case "review_heart": appendGrouped(state.likes, scopedId(row.parent_key), row.owner_id); break;
      case "category": state.registeredReviewCategories.push(row.payload.name); break;
    }
  }
  for (const row of sortedRows) {
    if (row.kind === "comment_heart") {
      const comment = commentsByKey.get(row.parent_key);
      if (comment && !comment.payload.deleted) {
        const reviewLikes = state.commentLikes[scopedId(comment.parent_key)] ??= {};
        appendGrouped(reviewLikes, scopedId(row.parent_key), row.owner_id);
      }
    }
  }
  return state;
}

function flattenSharedState(state, account) {
  const rows = new Map();
  const set = (kind, id, parentKey, owner, payload) => {
    const key = kind + ":" + id;
    rows.set(key, { key, kind, parent_key: parentKey, owner_id: owner, payload });
  };
  const item = (kind, parentKey, entry) => {
    const { id, author, ...payload } = entry;
    set(kind, id, parentKey, author, payload);
  };
  for (const entry of state.posts) item("review", null, entry);
  for (const entry of state.communityTopics || []) item("topic", null, entry);
  for (const [thread, comments] of Object.entries(state.comments || {})) {
    for (const entry of comments) item("review_comment", "review:" + thread, entry);
  }
  for (const [thread, comments] of Object.entries(state.communityComments || {})) {
    for (const entry of comments) item("topic_comment", "topic:" + thread, entry);
  }
  for (const [thread, accounts] of Object.entries(state.likes || {})) {
    for (const author of accounts) set("review_heart", "review:" + thread + ":" + author, "review:" + thread, author, {});
  }
  for (const comments of Object.values(state.commentLikes || {})) {
    for (const [comment, accounts] of Object.entries(comments)) {
      for (const author of accounts) set("comment_heart", "review_comment:" + comment + ":" + author, "review_comment:" + comment, author, {});
    }
  }
  for (const name of state.registeredReviewCategories || []) set("category", name, null, account, { name });
  for (const entry of state.activityNotifications?.[account] || []) {
    if (entry.read && (sharedState.activityNotifications?.[account] || []).some((record) => record.id === entry.id)) {
      set("seen", account + ":" + entry.id, null, account, {});
    }
  }
  return rows;
}

function stableValue(value) {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().filter((key) => value[key] !== undefined)
      .map((key) => [key, stableValue(value[key])]));
  }
  return value;
}

function unchangedPayload(left, right) {
  return JSON.stringify(stableValue(left)) === JSON.stringify(stableValue(right));
}

async function uploadNewPhotos(row, uploaded) {
  const photos = row.payload.photos;
  if (!Array.isArray(photos)) return row.payload;
  const result = [];
  for (const photo of photos) {
    if (!/^data:image\/(jpeg|webp);base64,/i.test(photo)) {
      result.push(photo);
      continue;
    }
    const blob = await (await fetch(photo)).blob();
    const ext = blob.type === "image/webp" ? "webp" : "jpg";
    const path = sharedAccount + "/" + crypto.randomUUID() + "." + ext;
    await cloudRequest(cloudClient.storage.from("sushi-photos").upload(path, blob, {cacheControl: "0"}));
    uploaded.push(path);
    result.push(cloudClient.storage.from("sushi-photos").getPublicUrl(path).data.publicUrl);
  }
  return { ...row.payload, photos: result };
}

function ownedPhotoPaths(payload, account) {
  const base = cloudClient.storage.from("sushi-photos").getPublicUrl(account + "/").data.publicUrl;
  return (payload?.photos || []).filter((url) => url.startsWith(base)).map((url) => account + "/" + url.slice(base.length));
}

function updateSharedContent(update) {
  return queueSharedWork(async () => {
    const next = update(sharedState);
    const desired = flattenSharedState(next, sharedAccount);
    const changes = [];
    const uploaded = [];
    const obsolete = [];
    const revisions = new Map(contentRows);
    try {
      for (const [key, row] of contentRows) {
        if (row.owner_id !== sharedAccount || row.kind === "seen" || row.kind === "category" || desired.has(key)) continue;
        if (row.parent_key && !desired.has(row.parent_key)) continue;
        changes.push({ op: "remove", key, previous: row.payload });
        obsolete.push(...ownedPhotoPaths(row.payload, sharedAccount));
        revisions.delete(key);
      }
      for (const [key, row] of desired) {
        const current = contentRows.get(key);
        if (current && (current.owner_id !== sharedAccount || unchangedPayload(current.payload, row.payload))) continue;
        if (!current && row.owner_id !== sharedAccount) continue;
        const payload = await uploadNewPhotos(row, uploaded);
        if (current) {
          changes.push({ op: "update", key, previous: current.payload, payload });
          const keep = new Set(ownedPhotoPaths(payload, sharedAccount));
          obsolete.push(...ownedPhotoPaths(current.payload, sharedAccount).filter((path) => !keep.has(path)));
        } else {
          changes.push({ op: "create", key, kind: row.kind, parent_key: row.parent_key, payload });
        }
        revisions.set(key, { ...row, owner_id: sharedAccount, payload, created_at: current?.created_at || new Date().toISOString() });
      }
      if (changes.length) {
        await cloudRequest(cloudClient.rpc("sushi_save_content", { p_changes: changes }));
      }
    } catch (error) {
      if (uploaded.length && error.code) await cloudClient.storage.from("sushi-photos").remove(uploaded);
      throw error;
    }
    for (const [key, row] of revisions) {
      if (row.parent_key && !revisions.has(row.parent_key)) revisions.delete(key);
    }
    if (obsolete.length) await cloudClient.storage.from("sushi-photos").remove(obsolete);
    contentRows = revisions;
    sharedState = assembleSharedState(sharedState.members, contentRows, sharedAccount, receivedCommunityHearts);
    sharedState.profileTemperatureLevels = next.profileTemperatureLevels || {};
    return sharedState;
  });
}
