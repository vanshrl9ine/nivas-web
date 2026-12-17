// Accounts the mock knows. Every password is `demo-password-1234`, as on the
// demo stack. Phones are in a fake range (+91 98000 0xxxx); emails use the
// reserved .demo / .test TLDs. Access tokens are `mock-access.<key>` (lib/auth.mjs).
import { uuidFrom } from "../lib/util.mjs";

export const DEMO_PASSWORD = "demo-password-1234";
/** Every OTP the mock sends is this code. */
export const MOCK_OTP_CODE = "123456";

const U = (key, fields) => ({
  key,
  id: uuidFrom(`user:${key}`),
  email: null,
  fullName: null,
  phone: null,
  role: "SEEKER",
  emailVerified: true,
  phoneVerified: false,
  hasPassword: true,
  sellerType: null,
  agencyName: null,
  agentReraNumber: null,
  agentReraState: null,
  enabled: true,
  createdAt: "2026-11-01T10:00:00Z",
  ...fields,
});

export const USERS = [
  U("seeker", { email: "seeker@nivas.demo", fullName: "Sana Seeker", phone: "+919800000101", phoneVerified: true }),
  // Signed in but never verified a phone: contact reveal answers 403 phone_verification_required.
  U("seeker-unverified", { email: "seeker-unverified@nivas.demo", fullName: "Uma Unverified", phone: null }),
  U("owner", { email: "owner@nivas.demo", fullName: "Priya Sharma", phone: "+919800000201", phoneVerified: true, role: "OWNER", sellerType: "OWNER" }),
  U("owner2", { email: "owner2@nivas.demo", fullName: "Rahul Verma", phone: "+919800000202", phoneVerified: true, role: "OWNER", sellerType: "OWNER" }),
  U("agent", {
    email: "agent@nivas.demo", fullName: "Arjun Mehta", phone: "+919800000301", phoneVerified: true, role: "AGENT", sellerType: "AGENT",
    agencyName: "Mehta Homes", agentReraNumber: "PRM/KA/RERA/1251/309/AG/180501/001234", agentReraState: "KA",
  }),
  U("admin", { email: "admin@nivas.demo", fullName: "Asha Admin", phone: "+919800000401", phoneVerified: true, role: "ADMIN" }),
  // A phone-only account (T-25): no email, no password.
  U("phone-only", { email: null, emailVerified: false, fullName: "Phone User", phone: "+919800000199", phoneVerified: true, hasPassword: false }),
  // A brand-new seller with no listings, for the seller zero state (F-34).
  U("new-owner", { email: "new-owner@nivas.demo", fullName: "Neha New", phone: "+919800000203", phoneVerified: true, role: "OWNER", sellerType: "OWNER" }),
  // A seller whose phone is not OTP-verified (DEC-64, UAT-239): their listing never reveals a number
  // (403 seller_enquiries_only); enquiries still work. Owns the Hyderabad listing h2kdp001.
  U("owner-unverified", { email: "owner-unverified@nivas.demo", fullName: "Vikram Rao", phone: "+919800000204", phoneVerified: false, role: "OWNER", sellerType: "OWNER" }),
];

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    emailVerified: user.emailVerified,
    phoneVerified: user.phoneVerified,
    hasPassword: user.hasPassword,
    sellerType: user.sellerType,
    agencyName: user.agencyName,
    agentReraNumber: user.agentReraNumber,
    agentReraState: user.agentReraState,
    createdAt: user.createdAt,
  };
}

/** First name plus last initial ("Priya S."); empty -> "Owner"/"Agent". */
export function displayName(user, type) {
  const parts = String(user?.fullName ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return type === "AGENT" ? "Agent" : "Owner";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}
