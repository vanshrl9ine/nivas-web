import { connection } from "next/server";

import { legalConfig, mailbox } from "@/lib/legal/company";

import { AccountPage } from "./account-view";

/** The privacy mailbox is runtime config (DEC-112 a), so it is read here, per request. */
export default async function Page() {
  await connection();
  return <AccountPage privacyEmail={mailbox("privacy", legalConfig())} />;
}
