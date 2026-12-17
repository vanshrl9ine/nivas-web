// The rules a line of e2e/pending.json must meet (DEC-75 b), shared by the Playwright loader
// (e2e/fixtures/pending.ts), `npm run e2e:pending -- --check` and the no-checkout scan.
//
//   "<check id>": { "ticket": "<id>[,<id>…]", "owner": "<lane>", "priority": "P0|P1|P2", "note"?: "<what is missing>" }
//
// The same keys as qa1's backend lists (DEC-80 a); the owner must own one of the ids (DEC-80 b).
//
// A ticket id is an unmerged backlog ticket (FE1-19, QA2-K), an open review finding (W1-FE1-1, B1-W1-3,
// Q1-W1-2) or a defect qa2 or qa1 filed (W2-QA2-FE1-3, W2-QA1-BE2-1). Never a decision or free text.

export const LANES = ["be1", "be2", "be3", "fe1", "fe2", "qa1", "qa2"];
export const PRIORITIES = ["P0", "P1", "P2"];

const TICKET = /^(?:(?:BE|FE)[1-3]-\d+|QA[12]-[A-Z])$/;
const FINDING = /^(?:W\d-(?:BE|FE|QA)[1-3]-\d+|[BFQ]\d-W\d-\d+)$/;
const DEFECT = /^W\d-QA[12]-(?:BE|FE|QA)[1-3]-\d+$/;

/** Whether one id is an allowed kind of item. */
export function allowedItem(id) {
  return TICKET.test(id) || FINDING.test(id) || DEFECT.test(id);
}

/**
 * The lane that fixes an item (DEC-80 b: a line's owner must own one of its ids): FE1-19 and QA2-K by their
 * prefix, a finding W1-FE1-1 or B1-W1-3 by its lane part, a defect W2-QA2-FE2-5 by the lane it was filed against.
 */
export function laneOf(id) {
  if (/^QA[12]-[A-Z]$/.test(id)) return `qa${id[2]}`;
  let m = /^W\d-QA[12]-(BE|FE|QA)([1-3])-\d+$/.exec(id);
  if (m) return `${m[1].toLowerCase()}${m[2]}`;
  m = /^W\d-(BE|FE|QA)([1-3])-\d+$/.exec(id);
  if (m) return `${m[1].toLowerCase()}${m[2]}`;
  m = /^([BFQ])(\d)-W\d-\d+$/.exec(id);
  if (m) return `${{ B: "be", F: "fe", Q: "qa" }[m[1]]}${m[2]}`;
  m = /^(BE|FE)([1-3])-\d+$/.exec(id);
  if (m) return `${m[1].toLowerCase()}${m[2]}`;
  return null;
}

/** The ids a `ticket` value names. */
export function itemsOf(ticket) {
  return String(ticket ?? "").split(/\s*,\s*/).filter(Boolean);
}

/** Problems with one line, as readable strings (empty when the line is valid). */
export function lineProblems(id, entry) {
  if (typeof entry !== "object" || entry === null) return [`"${id}": not an object`];
  const problems = [];
  const items = itemsOf(entry.ticket);
  if (!items.length) problems.push(`"${id}": no ticket`);
  for (const item of items) {
    if (!allowedItem(item)) problems.push(`"${id}": "${item}" is not a ticket, review finding or filed defect id (DEC-75 b)`);
  }
  if (!LANES.includes(entry.owner)) problems.push(`"${id}": owner "${entry.owner ?? ""}" is not one of ${LANES.join(", ")}`);
  else if (items.length && items.every(allowedItem) && !items.some((item) => laneOf(item) === entry.owner)) {
    problems.push(`"${id}": owner "${entry.owner}" owns none of ${items.join(", ")} (DEC-80 b)`);
  }
  if (!PRIORITIES.includes(entry.priority)) problems.push(`"${id}": priority "${entry.priority ?? ""}" is not one of ${PRIORITIES.join(", ")}`);
  // DEC-80 a: the note is optional, but a present one says something.
  if ("note" in entry && (typeof entry.note !== "string" || !entry.note.trim())) problems.push(`"${id}": an empty note`);
  return problems;
}

/** Every line of a parsed pending.json (keys starting with "$" are comments). */
export function linesOf(json) {
  return Object.entries(json).filter(([id]) => !id.startsWith("$"));
}
