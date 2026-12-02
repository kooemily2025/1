// friends.js — 사용자 조회, 친구 검색/추가/삭제 (상호 친구 관계)
import { collection, doc, getDoc, setDoc, deleteDoc, onSnapshot, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";

const userCache = new Map();
export const cacheUser = (u) => userCache.set(u.uid, u);
export const cachedUser = (uid) => userCache.get(uid);
export const clearUserCache = () => userCache.clear();

export async function getUser(uid) {
  if (userCache.has(uid)) return userCache.get(uid);
  let user = { uid, displayName: "알 수 없음", photoURL: "", friendCode: "" };
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) user = snap.data();
  } catch (e) {
    console.error("[LinkUp] 사용자 조회 실패:", e);
  }
  userCache.set(uid, user);
  return user;
}

// 두 사용자의 관계/1:1 방이 같은 ID를 쓰도록 uid를 정렬해 합친다.
export const pairId = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);

// ID로 사용자 검색. 형식이 틀리거나 없으면 null
export async function findByCode(raw) {
  let code = raw.trim().toUpperCase();
  if (!code.startsWith("@")) code = "@" + code;
  if (!/^@[A-Z]{2}\d{6}$/.test(code)) return null;
  const snap = await getDoc(doc(db, "friendCodes", code));
  return snap.exists() ? getUser(snap.data().uid) : null;
}

export async function addFriend(myUid, otherUid) {
  if (myUid === otherUid) throw new Error("자기 자신은 추가할 수 없습니다.");
  const members = [myUid, otherUid].sort();
  await setDoc(doc(db, "friendships", pairId(myUid, otherUid)), {
    members,
    status: "accepted",
    createdAt: serverTimestamp(),
  });
}

export const removeFriend = (myUid, otherUid) => deleteDoc(doc(db, "friendships", pairId(myUid, otherUid)));

// 친구 목록 실시간 구독. 콜백: (사용자배열) 또는 (null, 오류)
export function watchFriends(myUid, cb) {
  const q = query(collection(db, "friendships"), where("members", "array-contains", myUid));
  return onSnapshot(
    q,
    async (snap) => {
      const uids = snap.docs.map((d) => d.data().members.find((m) => m !== myUid));
      const users = await Promise.all(uids.map(getUser));
      users.sort((a, b) => a.displayName.localeCompare(b.displayName, "ko"));
      cb(users);
    },
    (err) => cb(null, err)
  );
}
