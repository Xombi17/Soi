/** The only file that talks to Firebase. Passwords go from here to Firebase and nowhere else. */
import { getApps, initializeApp } from "firebase/app";
import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, GoogleAuthProvider, onIdTokenChanged,
  reauthenticateWithCredential, reauthenticateWithPopup, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, signOut, type User as FirebaseUser,
} from "firebase/auth";
import { publish, setLogin } from "./session.ts";

function auth() {
  const app = getApps()[0] ?? initializeApp({
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  });
  return getAuth(app);
}

const show = (u: FirebaseUser | null) =>
  publish(u && { uid: u.uid, email: u.email, verified: u.emailVerified, password: u.providerData.some((p) => p.providerId === "password") });

let started = false;
export function start() {
  if (started) return;
  started = true;
  const held = auth();
  setLogin({
    token: async (fresh) => {
      await held.authStateReady();
      return (await held.currentUser?.getIdToken(fresh)) ?? null;
    },
    refused: (code) => {
      // Screens that need a login send the person to it; a payment in progress stays where it is.
      if (code === "UNAUTHENTICATED") void signOut(held);
      else if (held.currentUser) void held.currentUser.reload().then(() => show(held.currentUser));
    },
  });
  onIdTokenChanged(held, show);
}

export async function signUp(email: string, password: string) {
  const { user } = await createUserWithEmailAndPassword(auth(), email, password);
  // The account exists either way, and the next screen can send it again.
  await sendEmailVerification(user).catch(() => {});
}

export const logIn = async (email: string, password: string) => { await signInWithEmailAndPassword(auth(), email, password); };
/** Kept in one place: the Android app will need its own way in. */
export const logInWithGoogle = async () => { await signInWithPopup(auth(), new GoogleAuthProvider()); };
export const sendReset = (email: string) => sendPasswordResetEmail(auth(), email);

export async function resendVerification() {
  const user = auth().currentUser;
  if (user) await sendEmailVerification(user);
}

/** True once Firebase has seen the link followed. */
export async function checkVerified() {
  const user = auth().currentUser;
  if (!user) return false;
  await user.reload();
  if (!user.emailVerified) return false;
  // The token in hand still says unverified.
  await user.getIdToken(true);
  show(user);
  return true;
}

export const logOut = () => signOut(auth());

/** Proves it is still them, which Firebase asks for before it deletes an account. */
export async function confirmPerson(password: string | null) {
  const user = auth().currentUser!;
  if (password === null) await reauthenticateWithPopup(user, new GoogleAuthProvider());
  else await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password));
  await user.getIdToken(true);
}

export const deleteLogin = () => deleteUser(auth().currentUser!);
