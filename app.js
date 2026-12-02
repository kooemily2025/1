// app.js — 화면 전환과 모든 모듈 연결
import { watchAuth, loginWithGoogle, logout, ensureProfile, updateName } from "./auth.js";
import { reportError } from "./firebase.js";
import { findByCode, addFriend, removeFriend, watchFriends, getUser, cacheUser, cachedUser, clearUserCache } from "./friends.js";
import { openPrivateRoom, createGroup, inviteToGroup, leaveGroup, watchRooms } from "./rooms.js";
import { sendMessage, watchMessages } from "./chat.js";

const $ = (s) => document.querySelector(s);
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
};

let me = null, friends = [], rooms = [], view = "friends", roomId = null, searchResult;
let unsubs = [], unsubMsgs = null;
const dlg = $("#dialog");

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 3200);
}
async function run(ctx, fn) {
  try { return await fn(); } catch (e) { toast(reportError(ctx, e)); }
}
function avatar(url, name, cls = "") {
  const ini = h("div", { class: `av ${cls}` }, (name || "?").trim().charAt(0).toUpperCase());
  if (!url) return ini;
  const img = h("img", { class: `av ${cls}`, src: url, alt: "", referrerpolicy: "no-referrer" });
  img.onerror = () => img.replaceWith(ini);
  return img;
}
const fmtTime = (ts) => ts?.toDate ? ts.toDate().toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" }) : "";
function fmtList(ts) {
  if (!ts?.toDate) return "";
  const d = ts.toDate();
  return d.toDateString() === new Date().toDateString() ? fmtTime(ts) : d.toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" });
}
function openDialog(...nodes) { dlg.replaceChildren(...nodes); if (!dlg.open) dlg.showModal(); }
dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
const pickRow = (u) => h("label", { class: "row pick" }, h("input", { type: "checkbox", value: u.uid }), avatar(u.photoURL, u.displayName), h("span", { class: "grow" }, u.displayName));
const checkedUids = () => [...dlg.querySelectorAll("input[type=checkbox]:checked")].map((c) => c.value);

/* ---------- 로그인 / 앱 시작 ---------- */
$("#btn-login").addEventListener("click", () => run("로그인", loginWithGoogle));

watchAuth(async (user) => {
  stopAll();
  if (!user) {
    $("#app").classList.add("hidden");
    $("#login-screen").classList.remove("hidden");
    return;
  }
  try {
    me = await ensureProfile(user);
    cacheUser(me);
    startApp();
  } catch (e) {
    toast(reportError("프로필 생성", e));
  }
});

function startApp() {
  $("#login-screen").classList.add("hidden");
  $("#app").classList.remove("hidden");
  unsubs.push(watchFriends(me.uid, (list, err) => {
    if (err) return toast(reportError("친구 목록", err));
    friends = list;
    if (view === "add") drawResult(); else if (view === "friends") render();
  }));
  unsubs.push(watchRooms(me.uid, (list, err) => {
    if (err) return toast(reportError("채팅 목록", err));
    rooms = list;
    if (view === "chats") render();
    updateChatHeader();
  }));
  setView("friends");
}

function stopAll() {
  unsubs.forEach((f) => f());
  unsubs = [];
  closeRoom();
  me = null; friends = []; rooms = []; searchResult = undefined;
  clearUserCache();
}

/* ---------- 화면 전환 ---------- */
$("#nav").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-view]");
  if (b) setView(b.dataset.view);
});
function setView(v) { view = v; render(); }

function render() {
  document.querySelectorAll("#nav button").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
  const actions = $("#panel-actions");
  actions.replaceChildren();
  const fn = { friends: renderFriends, chats: renderChats, add: renderAdd, me: renderMe }[view];
  fn($("#panel-body"), $("#panel-title"), actions);
}

const row = (av, name, sub, meta, onclick, on) =>
  h("button", { class: `row${on ? " on" : ""}`, onclick }, av, h("div", { class: "grow" }, h("div", { class: "name" }, name), h("div", { class: "sub clip" }, sub || "")), meta);

function renderFriends(body, title) {
  title.textContent = `친구 ${friends.length}`;
  body.replaceChildren(...(friends.length
    ? friends.map((f) => row(avatar(f.photoURL, f.displayName), f.displayName, f.friendCode, null, () => showProfile(f)))
    : [h("p", { class: "hint" }, "아직 친구가 없어요. '추가' 탭에서 친구의 ID로 검색해 보세요.")]));
}

function showProfile(u) {
  const isFriend = friends.some((f) => f.uid === u.uid);
  openDialog(h("div", { class: "profile" },
    avatar(u.photoURL, u.displayName, "lg"),
    h("h2", {}, u.displayName),
    h("p", { class: "sub" }, u.friendCode),
    h("div", { class: "actions" },
      isFriend && h("button", { class: "btn", onclick: () => { dlg.close(); startPrivate(u.uid); } }, "채팅"),
      isFriend && h("button", { class: "btn danger", onclick: () => delFriend(u) }, "친구 삭제"),
      h("button", { class: "btn ghost", onclick: () => dlg.close() }, "닫기"))));
}
async function delFriend(u) {
  if (!confirm(`${u.displayName}님을 친구에서 삭제할까요?`)) return;
  await run("친구 삭제", () => removeFriend(me.uid, u.uid));
  dlg.close();
}

/* ---------- 친구 검색/추가 ---------- */
function renderAdd(body, title) {
  title.textContent = "친구 추가";
  const input = h("input", { class: "input", placeholder: "@AB123456", maxlength: "9", autocomplete: "off" });
  const go = async () => {
    if (!input.value.trim()) return;
    const r = await run("친구 검색", () => findByCode(input.value));
    if (r === undefined) return; // 오류는 run()이 이미 안내함
    searchResult = r;
    drawResult();
  };
  body.replaceChildren(
    h("form", { class: "search", onsubmit: (e) => { e.preventDefault(); go(); } }, input, h("button", { class: "btn" }, "검색")),
    h("div", { id: "add-result" }));
  drawResult();
}
function drawResult() {
  const box = $("#add-result");
  if (!box) return;
  if (searchResult === undefined) return box.replaceChildren(h("p", { class: "hint" }, "친구의 ID(예: @AB123456)를 입력해 검색하세요."));
  if (searchResult === null) return box.replaceChildren(h("p", { class: "hint" }, "ID 형식이 올바르지 않거나 해당 사용자를 찾을 수 없습니다."));
  const u = searchResult;
  const state = u.uid === me.uid ? h("span", { class: "tag" }, "내 계정")
    : friends.some((f) => f.uid === u.uid) ? h("span", { class: "tag" }, "이미 친구")
    : h("button", { class: "btn small", onclick: () => run("친구 추가", async () => { await addFriend(me.uid, u.uid); toast(`${u.displayName}님과 친구가 되었어요.`); }) }, "친구 추가");
  box.replaceChildren(h("div", { class: "row static" }, avatar(u.photoURL, u.displayName), h("div", { class: "grow" }, h("div", { class: "name" }, u.displayName), h("div", { class: "sub" }, u.friendCode)), state));
}

/* ---------- 채팅 목록 / 그룹 ---------- */
function renderChats(body, title, actions) {
  title.textContent = "채팅";
  actions.append(h("button", { class: "btn small", onclick: showGroupCreate }, "새 그룹"));
  body.replaceChildren(...(rooms.length ? rooms.map((r) => {
    const group = r.type === "group";
    const nameEl = h("div", { class: "name" }, group ? r.name : "…");
    const avBox = h("div", { class: "avbox" }, avatar(group ? r.photoURL : "", group ? r.name : "?"));
    if (!group) getUser(r.members.find((m) => m !== me.uid)).then((u) => { nameEl.textContent = u.displayName; avBox.replaceChildren(avatar(u.photoURL, u.displayName)); });
    return h("button", { class: `row${r.id === roomId ? " on" : ""}`, onclick: () => openRoom(r.id) },
      avBox, h("div", { class: "grow" }, nameEl, h("div", { class: "sub clip" }, r.lastMessage || "대화를 시작해 보세요")), h("div", { class: "time" }, fmtList(r.lastMessageAt)));
  }) : [h("p", { class: "hint" }, "대화가 없어요. 친구 프로필에서 채팅을 시작하거나 새 그룹을 만들어 보세요.")]));
}

function showGroupCreate() {
  if (!friends.length) return toast("먼저 친구를 추가해 주세요.");
  const name = h("input", { class: "input", placeholder: "그룹 이름", maxlength: "50" });
  const photo = h("input", { class: "input", placeholder: "그룹 이미지 주소 (선택, https://…)", type: "url" });
  const go = async () => {
    const uids = checkedUids();
    if (!name.value.trim()) return toast("그룹 이름을 입력해 주세요.");
    if (!uids.length) return toast("초대할 친구를 선택해 주세요.");
    const id = await run("그룹 생성", () => createGroup(me.uid, { name: name.value.trim(), photoURL: photo.value.trim(), memberUids: uids }));
    if (id) { dlg.close(); setView("chats"); openRoom(id); }
  };
  openDialog(h("h2", {}, "새 그룹"), name, photo, h("div", { class: "picklist" }, friends.map(pickRow)),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: go }, "만들기"), h("button", { class: "btn ghost", onclick: () => dlg.close() }, "취소")));
}

async function showGroupInfo() {
  const r = rooms.find((x) => x.id === roomId);
  if (!r || r.type !== "group") return;
  const users = await Promise.all(r.members.map(getUser));
  const invitable = friends.filter((f) => !r.members.includes(f.uid));
  const invite = async () => {
    const uids = checkedUids();
    if (!uids.length) return toast("초대할 친구를 선택해 주세요.");
    await run("친구 초대", () => inviteToGroup(r.id, uids));
    dlg.close();
  };
  const leave = async () => {
    if (!confirm("이 그룹에서 나갈까요?")) return;
    const id = r.id;
    closeRoom();
    await run("그룹 나가기", () => leaveGroup(id, me.uid));
    dlg.close();
  };
  openDialog(h("h2", {}, r.name), h("p", { class: "sub" }, `참여자 ${users.length}명`),
    h("div", { class: "picklist" }, users.map((u) => h("div", { class: "row static" }, avatar(u.photoURL, u.displayName), h("span", { class: "grow" }, u.displayName + (u.uid === me.uid ? " (나)" : ""))))),
    invitable.length > 0 && h("h3", {}, "친구 초대"),
    invitable.length > 0 && h("div", { class: "picklist" }, invitable.map(pickRow)),
    h("div", { class: "actions" },
      invitable.length > 0 && h("button", { class: "btn", onclick: invite }, "초대"),
      h("button", { class: "btn danger", onclick: leave }, "나가기"),
      h("button", { class: "btn ghost", onclick: () => dlg.close() }, "닫기")));
}
$("#btn-info").addEventListener("click", showGroupInfo);

/* ---------- 내 정보 ---------- */
function renderMe(body, title) {
  title.textContent = "내 정보";
  const name = h("input", { class: "input", value: me.displayName, maxlength: "50" });
  const save = async () => {
    const v = name.value.trim();
    if (!v) return toast("이름을 입력해 주세요.");
    await run("이름 저장", async () => { await updateName(me.uid, v); me.displayName = v; cacheUser(me); toast("저장했어요."); });
  };
  const copy = () => navigator.clipboard?.writeText(me.friendCode).then(() => toast("ID를 복사했어요."), () => toast("복사하지 못했어요."));
  body.replaceChildren(h("div", { class: "profile pad" },
    avatar(me.photoURL, me.displayName, "lg"),
    h("div", { class: "field" }, h("label", {}, "이름"), name, h("button", { class: "btn", onclick: save }, "이름 저장")),
    h("div", { class: "field" }, h("label", {}, "내 ID"), h("div", { class: "idbox" }, h("strong", {}, me.friendCode), h("button", { class: "btn ghost", onclick: copy }, "복사"))),
    h("button", { class: "btn danger", onclick: () => logout() }, "로그아웃")));
}

/* ---------- 채팅 화면 ---------- */
async function startPrivate(uid) {
  const id = await run("채팅방 열기", () => openPrivateRoom(me.uid, uid));
  if (id) openRoom(id);
}

const isGroupRoom = () => {
  const r = rooms.find((x) => x.id === roomId);
  return r ? r.type === "group" : !roomId.includes("_");
};

function updateChatHeader() {
  if (!roomId) return;
  const r = rooms.find((x) => x.id === roomId);
  const group = isGroupRoom();
  $("#btn-info").classList.toggle("hidden", !group);
  if (group) {
    $("#chat-title").textContent = r?.name || "그룹";
    $("#chat-sub").textContent = r ? `참여자 ${r.members.length}명` : "";
  } else {
    const id = roomId;
    $("#chat-sub").textContent = "";
    getUser(id.split("_").find((x) => x !== me.uid)).then((u) => { if (roomId === id) $("#chat-title").textContent = u.displayName; });
  }
}

function openRoom(id) {
  unsubMsgs?.();
  roomId = id;
  $("#chat-empty").classList.add("hidden");
  $("#chat-room").classList.remove("hidden");
  document.body.classList.add("chat-open");
  $("#messages").replaceChildren();
  updateChatHeader();
  if (view === "chats") render();
  unsubMsgs = watchMessages(id, async (msgs, err) => {
    if (err) return roomId === id && toast(reportError("메시지 수신", err));
    await Promise.all([...new Set(msgs.map((m) => m.senderId))].map(getUser));
    if (roomId === id) drawMessages(msgs);
  });
  if (matchMedia("(min-width: 860px)").matches) $("#msg-input").focus();
}

function closeRoom() {
  unsubMsgs?.();
  unsubMsgs = null;
  roomId = null;
  document.body.classList.remove("chat-open");
  $("#chat-room").classList.add("hidden");
  $("#chat-empty").classList.remove("hidden");
  if (me && view === "chats") render();
}
$("#btn-back").addEventListener("click", closeRoom);

function drawMessages(msgs) {
  const box = $("#messages");
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
  const group = isGroupRoom();
  box.replaceChildren(...(msgs.length ? msgs.map((m) => {
    const mine = m.senderId === me.uid;
    const u = cachedUser(m.senderId);
    return h("div", { class: `msg ${mine ? "mine" : "theirs"}` },
      !mine && avatar(u?.photoURL, u?.displayName),
      h("div", { class: "side" },
        !mine && group && h("div", { class: "sender" }, u?.displayName || ""),
        h("div", { class: "line" }, h("div", { class: "bubble" }, m.text), h("span", { class: "time" }, fmtTime(m.createdAt)))));
  }) : [h("p", { class: "hint" }, "첫 메시지를 보내 보세요.")]));
  if (stick) box.scrollTop = box.scrollHeight;
}

$("#msg-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#msg-input");
  const text = input.value;
  if (!text.trim() || !roomId) return;
  input.value = "";
  try {
    await sendMessage(roomId, me.uid, text);
  } catch (err) {
    toast(reportError("메시지 전송", err));
    input.value = text; // 전송 실패 시 입력 내용 복구
  }
});
