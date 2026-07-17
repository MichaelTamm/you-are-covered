import {initializeApp, getApps, getApp} from 'firebase/app';
import {getAuth} from 'firebase/auth';
import {getFirestore} from 'firebase/firestore';

const firebaseConfig = {
  projectId: "gen-lang-client-0667002513",
  appId: "1:863342058172:web:0c23110ed80a17f6b38eb9",
  apiKey: "AIzaSyCfpTew1ebG_PpgzIwAbtM_txQvaaKa3Ag",
  authDomain: "gen-lang-client-0667002513.firebaseapp.com",
  storageBucket: "gen-lang-client-0667002513.firebasestorage.app",
  messagingSenderId: "863342058172"
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

// Initialize Firestore with the specific databaseId as the second parameter
const firestore = getFirestore(app, "ai-studio-youarecovered-c9e9c844-7689-43fd-ab7d-559ee23b7c20");

const auth = getAuth(app);

export {app, firestore, auth};
