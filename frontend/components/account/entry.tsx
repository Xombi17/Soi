"use client";
import dynamic from "next/dynamic";

// Compared here, so a build with no accounts carries no Firebase.
const Menu = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ? dynamic(() => import("./menu")) : null;

/** The wallet's log out and delete. */
export const AccountEntry = ({ onLeave }: { onLeave?: () => void }) => (Menu ? <Menu onLeave={onLeave} /> : null);
