"use client";
import { Crashed, type Crash } from "@/components/crashed";

export default function Error(crash: Crash) {
  return <Crashed {...crash} />;
}
