// Общая настройка Firebase для сайта и панели администратора.
// Эти значения публичные: они задают адрес проекта, а не пароль.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getStorage } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';

const firebaseConfig = {
  apiKey: "AIzaSyBDyDe3ArROPum0YFbAn48Z-fUOca4IL2M",
  authDomain: "alzhelisa-site.firebaseapp.com",
  projectId: "alzhelisa-site",
  storageBucket: "alzhelisa-site.firebasestorage.app",
  messagingSenderId: "125273073688",
  appId: "1:125273073688:web:018d14b1dba760e2cefb6d"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);
