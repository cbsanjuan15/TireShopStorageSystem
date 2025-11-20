import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyC7Y29tN5L04OrYLbZ8i3IOrAKb7ax3mc8",
  authDomain: "tire-shop-layout-prototy-a2e29.firebaseapp.com",
  projectId: "tire-shop-layout-prototy-a2e29",
  storageBucket: "tire-shop-layout-prototy-a2e29.appspot.com",
  messagingSenderId: "938192567212",
  appId: "1:938192567212:web:b48dd684e6370d44c39809",
  measurementId: "G-YMB4KLJLZ5"
};

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
