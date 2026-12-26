"use client";
import { promptInstall, useInstallHelp } from "@/components/pwa";
import { Icon, Note } from "@/components/soi";
import { APP_NAME } from "@/lib/config";

/** The wallet's way to put the app on the home screen. Nothing where it cannot be done. */
export function InstallEntry() {
  const help = useInstallHelp();
  if (help === "button") return <button type="button" className="btn line wide" onClick={promptInstall}>Install {APP_NAME} <Icon name="plus" /></button>;
  if (help !== "ios") return null;
  return (
    <>
      <Note icon="plus">To install {APP_NAME}, tap Share, then Add to Home Screen.</Note>
      <p>The installed app starts fresh: log in and connect your wallet again. History saved in Safari does not move over.</p>
    </>
  );
}
