// chat.js — 메시지 전송과 실시간 수신 (1:1/그룹 공통)
import { collection, doc, writeBatch, onSnapshot, query, orderBy, limit, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { db } from "./firebase.js";

// 메시지 저장 + 채팅방의 마지막 메시지 갱신을 한 번에 처리
export async function sendMessage(roomId, uid, text) {
  const t = text.trim();
  if (!t) return;
  const msgRef = doc(collection(db, "rooms", roomId, "messages"));
  const batch = writeBatch(db);
  batch.set(msgRef, { senderId: uid, text: t, createdAt: serverTimestamp(), messageType: "text" });
  batch.update(doc(db, "rooms", roomId), { lastMessage: t.slice(0, 100), lastMessageAt: serverTimestamp() });
  await batch.commit();
}

// 최근 100개를 실시간 구독. 콜백: (메시지배열 오래된순) 또는 (null, 오류)
export function watchMessages(roomId, cb) {
  const q = query(collection(db, "rooms", roomId, "messages"), orderBy("createdAt", "desc"), limit(100));
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })).reverse()),
    (err) => cb(null, err)
  );
}
