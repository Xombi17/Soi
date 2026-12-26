import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

export const metadata: Metadata = { title: "Check your email" };

export default async function Page() {
  // Imported here, so a build with no accounts carries no Firebase.
  if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) notFound();
  const { CheckEmail } = await import("@/components/account/check-email");
  return <Suspense><CheckEmail /></Suspense>;
}
