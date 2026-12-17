import { DEMO_PASSWORD } from "../env";

/**
 * Accounts the suites sign in as. The mock API has all of them (README
 * "Accounts"); the shared demo stack has `seeker`, `owner` and `agent`, and the
 * rest are created per run with run-tagged emails (fixtures/run.ts) once the
 * journeys need them.
 */
export type AccountKey =
  | "seeker"
  | "seeker-unverified"
  | "owner"
  | "owner2"
  | "agent"
  | "admin"
  | "phone-only"
  | "new-owner"
  /** The mock's seller whose phone is not OTP-verified (DEC-64, UAT-239). Read-only: never verify it on the shared mock. */
  | "owner-unverified";

export interface Account {
  key: AccountKey;
  email: string | null;
  password: string;
  role: "SEEKER" | "OWNER" | "AGENT" | "ADMIN";
}

export const ACCOUNTS: Record<AccountKey, Account> = {
  seeker: { key: "seeker", email: "seeker@nivas.demo", password: DEMO_PASSWORD, role: "SEEKER" },
  "seeker-unverified": {
    key: "seeker-unverified",
    email: "seeker-unverified@nivas.demo",
    password: DEMO_PASSWORD,
    role: "SEEKER",
  },
  owner: { key: "owner", email: "owner@nivas.demo", password: DEMO_PASSWORD, role: "OWNER" },
  owner2: { key: "owner2", email: "owner2@nivas.demo", password: DEMO_PASSWORD, role: "OWNER" },
  agent: { key: "agent", email: "agent@nivas.demo", password: DEMO_PASSWORD, role: "AGENT" },
  admin: { key: "admin", email: "admin@nivas.demo", password: DEMO_PASSWORD, role: "ADMIN" },
  "phone-only": { key: "phone-only", email: null, password: DEMO_PASSWORD, role: "SEEKER" },
  "new-owner": { key: "new-owner", email: "new-owner@nivas.demo", password: DEMO_PASSWORD, role: "OWNER" },
  "owner-unverified": {
    key: "owner-unverified",
    email: "owner-unverified@nivas.demo",
    password: DEMO_PASSWORD,
    role: "OWNER",
  },
};
