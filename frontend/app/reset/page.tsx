import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Forgot password" };

export default async function Page() {
  // Imported here, so a build with no accounts carries no Firebase.
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) notFound();
  const { AccountForm } = await import("@/components/account/form");
  return <Suspense><AccountForm kind="reset" /></Suspense>;
}
