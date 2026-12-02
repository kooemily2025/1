// auth.js — Google 로그인, 로그인 상태 감시, 프로필/고유 ID 발급
import { signInWithPopup, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { doc, getDoc, runTransaction, updateDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { auth, db, provider } from "./firebase.js";

export const loginWithGoogle = () => signInWithPopup(auth, provider);
export const logout = () => signOut(auth);
export const watchAuth = (cb) => onAuthStateChanged(auth, cb); // 로그인 상태는 브라우저에 자동 유지됨

// @AB123456 형식 (영문 대문자 2자 + 숫자 6자)
function randomCode() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const l = () => L[Math.floor(Math.random() * L.length)];
  const n = String(Math.floor(Math.random() * 1000000)).padStart(6, "0");
  return `@${l()}${l()}${n}`;
}

// 프로필이 없으면 만들고(고유 ID 발급), 있으면 그대로 불러온다.
export async function ensureProfile(user) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) return snap.data();

  for (let i = 0; i < 10; i++) {
    const code = randomCode();
    try {
      await runTransaction(db, async (tx) => {
        const codeRef = doc(db, "friendCodes", code);
        if ((await tx.get(codeRef)).exists()) throw new Error("code-taken");
        tx.set(codeRef, { uid: user.uid });
        tx.set(ref, {
          uid: user.uid,
          friendCode: code,
          displayName: user.displayName || "사용자",
          photoURL: user.photoURL || "",
          createdAt: serverTimestamp(),
        });
      });
      return (await getDoc(ref)).data();
    } catch (e) {
      if (e.message !== "code-taken") throw e;
    }
  }
  throw new Error("고유 ID를 발급하지 못했습니다. 다시 시도해 주세요.");
}

export const updateName = (uid, displayName) => updateDoc(doc(db, "users", uid), { displayName });
