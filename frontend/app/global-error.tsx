"use client";
import { Crashed, type Crash } from "@/components/crashed";
import { APP_NAME } from "@/lib/config";
import { fonts } from "./fonts";
import "@/styles/tokens.css";
import "./globals.css";
import "@/styles/motion.css";

export default function GlobalError(crash: Crash) {
  return (
    <html lang="en" className={fonts}>
      <body>
        <title>{`Something went wrong | ${APP_NAME}`}</title>
        <Crashed {...crash} />
      </body>
    </html>
  );
}
