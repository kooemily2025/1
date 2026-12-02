// firebase.js — Firebase 초기화와 공통 오류 처리
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Firebase Console > 프로젝트 설정 > 내 앱(웹)에서 복사한 값으로 교체하세요.
// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyD1vq6L4nuzQH1BJbPgubXQMhA-VKS11Og",
  authDomain: "link-up-3443e.firebaseapp.com",
  projectId: "link-up-3443e",
  storageBucket: "link-up-3443e.firebasestorage.app",
  messagingSenderId: "289762543997",
  appId: "1:289762543997:web:17bbc4b530827f1b796414",
  measurementId: "G-GE4XSJYC33"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const provider = new GoogleAuthProvider();

// 콘솔에 원인을 남기고, 사용자에게 보여줄 문구를 돌려준다. (권한 오류 / 인증 오류 구분)
export function reportError(context, err) {
  const code = err?.code || "unknown";
  console.error(`[LinkUp] ${context} 실패 (${code}):`, err);
  if (code === "permission-denied") return "권한 오류: Firestore 보안 규칙이 요청을 거부했습니다.";
  if (code === "unauthenticated") return "인증 오류: 다시 로그인해 주세요.";
  if (code === "auth/popup-closed-by-user") return "로그인 창이 닫혔습니다.";
  if (code === "auth/unauthorized-domain") return "인증 오류: Firebase 승인된 도메인에 이 주소를 추가해 주세요.";
  if (code.startsWith("auth/")) return `인증 오류: ${code}`;
  if (code === "unavailable") return "네트워크 연결을 확인해 주세요.";
  return `${context} 중 오류가 발생했습니다. (${code})`;
}
