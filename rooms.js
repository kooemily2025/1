// rooms.js — 1:1/그룹 채팅방 생성, 초대, 나가기, 목록 구독
import { collection, doc, getDoc, setDoc, addDoc, updateDoc, arrayUnion, arrayRemove, onSnapshot, query, where, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";
import { pairId } from "./friends.js";

// 1:1 방: ID = 두 uid를 정렬해 합친 값 (항상 같은 방을 연다)
export async function openPrivateRoom(myUid, friendUid) {
  const id = pairId(myUid, friendUid);
  const ref = doc(db, "rooms", id);
  if (!(await getDoc(ref)).exists()) {
    await setDoc(ref, {
      type: "private",
      members: [myUid, friendUid].sort(),
      name: "",
      photoURL: "",
      lastMessage: "",
      lastMessageAt: serverTimestamp(),
      createdBy: myUid,
      createdAt: serverTimestamp(),
    });
  }
  return id;
}

export async function createGroup(myUid, { name, photoURL, memberUids }) {
  const ref = await addDoc(collection(db, "rooms"), {
    type: "group",
    members: [...new Set([myUid, ...memberUids])],
    name,
    photoURL: /^https?:\/\//.test(photoURL || "") ? photoURL : "",
    lastMessage: "",
    lastMessageAt: serverTimestamp(),
    createdBy: myUid,
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

export const inviteToGroup = (roomId, uids) => updateDoc(doc(db, "rooms", roomId), { members: arrayUnion(...uids) });
export const leaveGroup = (roomId, uid) => updateDoc(doc(db, "rooms", roomId), { members: arrayRemove(uid) });

// 내 채팅방 목록 실시간 구독 (최근 메시지 순). 콜백: (방배열) 또는 (null, 오류)
export function watchRooms(myUid, cb) {
  const q = query(collection(db, "rooms"), where("members", "array-contains", myUid));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));
      const t = (r) => r.lastMessageAt?.toMillis?.() ?? 0;
      list.sort((a, b) => t(b) - t(a));
      cb(list);
    },
    (err) => cb(null, err)
  );
}
