/**
 * The demo build's stand-in for the backend, the audit-service and the blockchain.
 *
 * Used only when VITE_DEMO=true, so the app can be tried from a plain web page. It follows
 * the same workflow rules as backend/src/routes, but keeps everything in this browser tab.
 * The "chain" is an object here, and hashes are SHA-256 instead of keccak256.
 */
import type {
  AnalyticsSummary, Anomaly, Batch, Equipment, EquipmentCalibration, ManufacturingRecord,
  RecordContent, RecordEvent, RecordEventType, RecordStatus, Role, User,
} from "../types";

type StoredRecord = Omit<ManufacturingRecord, "batch" | "equipment" | "anomalies" | "events">;
type StoredUser = User & { createdAt: string };
interface ChainEntry { pending: string | null; anchored: string | null; at: string | null; tx: string | null }

interface State {
  users: StoredUser[];
  passwords: Record<string, string>;
  batches: Batch[];
  equipment: Equipment[];
  records: StoredRecord[];
  calibrations: EquipmentCalibration[];
  events: RecordEvent[];
  chain: Record<string, ChainEntry>;
  sessions: { api: string | null; audit: string | null };
  nextId: number;
}

const STORAGE_KEY = "pharmachain-demo-v1";
const PASSWORD = "demo1234";

class DemoError extends Error {}
const fail = (message: string): never => {
  throw new DemoError(message);
};

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)])
  );
}

async function hash(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(sorted(value)));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return "0x" + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const snapshotOf = (r: StoredRecord) => ({ stage: r.stage, equipmentId: r.equipmentId, content: r.content });
const calibrationContent = (c: EquipmentCalibration) => ({
  equipmentId: c.equipmentId, certificateNumber: c.certificateNumber, technician: c.technician,
  calibratedAt: c.calibratedAt, nextDueAt: c.nextDueAt,
});

/** The same two checks as backend/src/anomaly/rules.ts, with its default limits. */
function anomaliesOf(r: StoredRecord): Anomaly[] {
  if (!r.reviewedAt) return [];
  const reviewed = new Date(r.reviewedAt);
  const found: Anomaly[] = [];
  if (r.submittedAt && reviewed.getTime() - new Date(r.submittedAt).getTime() < 60_000) {
    found.push({ id: "fast-approval", label: "Approved unusually fast (< 1 minute after submission)" });
  }
  const weekend = [0, 6].includes(reviewed.getDay());
  if (weekend || reviewed.getHours() < 8 || reviewed.getHours() >= 18) {
    found.push({ id: "off-hours-approval", label: "Approved outside normal business hours" });
  }
  return found;
}

/** A moment on a past working day, so the sample approvals are not flagged by accident. */
function workday(daysBack: number, hour: number, minute = 0): string {
  const date = new Date();
  for (let left = daysBack; left > 0; ) {
    date.setDate(date.getDate() - 1);
    if (![0, 6].includes(date.getDay())) left--;
  }
  date.setHours(hour, minute, 0, 0);
  return date.toISOString();
}

async function sampleState(): Promise<State> {
  const state: State = {
    users: ([["admin", "Demo Admin", "ADMIN"], ["operator", "Demo Operator", "OPERATOR"], ["qa", "Demo QA Manager", "QA_MANAGER"], ["auditor", "Demo Auditor", "AUDITOR"]] as [string, string, Role][])
      .map(([id, name, role]) => ({ id: `user-${id}`, email: `${id}@pharmachain.demo`, name, role, createdAt: workday(40, 9) })),
    passwords: {}, batches: [], equipment: [], records: [], calibrations: [], events: [], chain: {},
    sessions: { api: null, audit: null }, nextId: 1,
  };
  for (const [id, code, name, type, status] of [
    ["eq-1", "MIXER-01", "High-shear mixer", "Mixer", "ACTIVE"],
    ["eq-2", "PRESS-02", "Rotary tablet press", "Tablet press", "ACTIVE"],
    ["eq-3", "COATER-01", "Film coater", "Coater", "MAINTENANCE"],
  ] as const) state.equipment.push({ id, code, name, type, status });

  for (const [n, [equipmentId, back, signed]] of ([["eq-1", 30, true], ["eq-2", 25, true], ["eq-3", 1, false]] as [string, number, boolean][]).entries()) {
    const calibration: EquipmentCalibration = {
      id: `cal-${n + 1}`, equipmentId, certificateNumber: `CAL-${1041 + n}`, technician: "S. Rao",
      calibratedAt: workday(back, 10), nextDueAt: new Date(Date.now() + 200 * 86_400_000).toISOString(),
      contentHash: null, anchorProposedAt: workday(back, 11), anchorProposedBy: "operator@pharmachain.demo",
      anchorCoSignedBy: signed ? "auditor@pharmachain.demo" : null, anchoredTxHash: null,
      anchoredAt: signed ? workday(back, 12) : null, createdAt: workday(back, 11),
    };
    calibration.contentHash = await hash(calibrationContent(calibration));
    calibration.anchoredTxHash = signed ? await hash(["tx", calibration.id]) : null;
    state.chain[calibration.id] = {
      pending: signed ? null : calibration.contentHash, anchored: signed ? calibration.contentHash : null,
      at: calibration.anchoredAt, tx: calibration.anchoredTxHash,
    };
    state.calibrations.push(calibration);
  }

  const batches: [string, string, number, number, [string, string | null, RecordContent, RecordStatus, number][]][] = [
    ["PCM-2026-014", "Paracetamol 500 mg tablets", 100000, 8, [
      ["Mixing", "eq-1", { operator: "A. Nair", netWeightKg: 48.2, mixingTimeMin: 25 }, "ANCHORED", 42],
      ["Compression", "eq-2", { operator: "R. Iyer", tabletWeightMg: 602, hardnessN: 88 }, "ANCHORED", 35],
      ["Packaging", null, { operator: "M. Das", observedQuantity: 99640, notes: "Blister packs of 10" }, "APPROVED", 27],
    ]],
    ["IBU-2026-009", "Ibuprofen 400 mg tablets", 60000, 4, [
      ["Mixing", "eq-1", { operator: "A. Nair", netWeightKg: 31.5, mixingTimeMin: 20 }, "ANCHORED", 0.3],
      ["Compression", "eq-2", { operator: "R. Iyer", tabletWeightMg: 512, hardnessN: 91 }, "SUBMITTED", 0],
    ]],
    ["CET-2026-003", "Cetirizine 10 mg tablets", 80000, 1, [
      ["Mixing", "eq-1", { operator: "K. Reddy", netWeightKg: 12.8 }, "REJECTED", 18],
      ["Compression", null, { operator: "K. Reddy", tabletWeightMg: 121 }, "DRAFT", 0],
    ]],
  ];
  for (const [b, [batchNumber, product, plannedQuantity, back, records]] of batches.entries()) {
    const batchId = `batch-${b + 1}`;
    state.batches.push({ id: batchId, batchNumber, product, plannedQuantity, createdAt: workday(back, 9) });
    for (const [r, [stage, equipmentId, content, status, reviewMinutes]] of records.entries()) {
      const created = workday(back, 10 + r);
      const at = (minutes: number) => new Date(new Date(created).getTime() + minutes * 60_000).toISOString();
      const submitted = status === "DRAFT" ? null : at(10);
      const reviewed = submitted && status !== "SUBMITTED" ? at(10 + reviewMinutes) : null;
      const anchored = status === "ANCHORED" ? at(90) : null;
      const proposed = status === "ANCHORED" || status === "APPROVED" ? reviewed : null;
      const record: StoredRecord = {
        id: `rec-${b + 1}${r + 1}`, batchId, equipmentId, stage, content, status, contentHash: null, anchoredSnapshot: null,
        anchoredTxHash: null, anchoredAt: anchored, anchorProposedAt: proposed,
        anchorProposedBy: proposed ? "qa@pharmachain.demo" : null, anchorCoSignedBy: anchored ? "auditor@pharmachain.demo" : null,
        submittedAt: submitted, reviewedAt: reviewed, reviewedBy: reviewed ? "qa@pharmachain.demo" : null,
        rejectionReason: status === "REJECTED" ? "Mixing time is missing" : null, createdAt: created, updatedAt: reviewed ?? created,
      };
      const contentHash = await hash(snapshotOf(record));
      if (anchored) {
        record.contentHash = contentHash;
        record.anchoredSnapshot = structuredClone(snapshotOf(record));
        record.anchoredTxHash = await hash(["tx", record.id]);
      }
      if (proposed) state.chain[record.id] = { pending: anchored ? null : contentHash, anchored: anchored ? contentHash : null, at: anchored, tx: record.anchoredTxHash };
      state.records.push(record);
      const log = (type: RecordEventType, createdAt: string | null, who: string, detail: string | null = null) => {
        if (createdAt) state.events.push({ id: `ev-${state.nextId++}`, recordId: record.id, stage, type, actor: `${who}@pharmachain.demo`, detail, createdAt });
      };
      log("CREATED", created, "operator");
      log("SUBMITTED", submitted, "operator");
      log(status === "REJECTED" ? "REJECTED" : "APPROVED", reviewed, "qa", record.rejectionReason);
      log("ANCHOR_PROPOSED", proposed, "qa");
      log("ANCHORED", anchored, "auditor", record.anchoredTxHash);
    }
  }
  return state;
}

let state: State | null = null;

async function load(): Promise<State> {
  if (state) return state;
  try {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (saved) state = JSON.parse(saved) as State;
  } catch {
    // Storage can be blocked. The demo then lasts until the page is reloaded.
  }
  return (state ??= await sampleState());
}

export function resetDemo() {
  state = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing was saved, so there is nothing to clear.
  }
}

interface Call { service: "api" | "audit"; method: string; path: string; body: Record<string, unknown> }

export async function demoRequest(service: "api" | "audit", path: string, options?: RequestInit): Promise<unknown> {
  await new Promise((done) => setTimeout(done, 120)); // long enough to see the button react
  const s = await load();
  const body = options?.body ? (JSON.parse(String(options.body)) as Record<string, unknown>) : {};
  const result = await handle(s, { service, method: options?.method ?? "GET", path, body });
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // See load(): the demo still works without storage.
  }
  // Copies, so the screens can't change the stored data without a request.
  return result === undefined ? undefined : structuredClone(result);
}

async function handle(s: State, { service, method, path, body }: Call): Promise<unknown> {
  const [pathname, query = ""] = path.split("?");
  const parts = pathname.split("/").filter(Boolean);
  const route = `${method} /${parts[0]}`;
  const params = new URLSearchParams(query);
  const session = s.users.find((u) => u.id === s.sessions[service]) ?? null;
  const userView = ({ id, email, name, role }: User): User => ({ id, email, name, role });

  if (route === "POST /auth" && parts[1] === "login") {
    const user = s.users.find((u) => u.email === body.email);
    if (!user || body.password !== (s.passwords[user.id] ?? PASSWORD)) return fail("Invalid email or password");
    if (service === "audit" && !["AUDITOR", "ADMIN"].includes(user.role)) return fail("Only Auditor and Admin accounts may use the audit service");
    s.sessions[service] = user.id;
    return { user: userView(user) };
  }
  if (route === "POST /auth" && parts[1] === "logout") {
    s.sessions[service] = null;
    return undefined;
  }

  if (route === "GET /public") {
    const batch = s.batches.find((b) => b.batchNumber === decodeURIComponent(parts[2] ?? ""));
    if (!batch) return fail("No batch found with this batch number");
    const records = await Promise.all(s.records.filter((r) => r.batchId === batch.id).map(async (r) => {
      const anchored = r.status === "ANCHORED";
      return {
        recordId: r.id, label: r.stage, status: r.status, anchored,
        matches: anchored ? (await hash(snapshotOf(r))) === s.chain[r.id].anchored : null, anchoredAt: r.anchoredAt,
      };
    }));
    return { batchId: batch.batchNumber, product: batch.product, plannedQuantity: batch.plannedQuantity, records };
  }

  const me = session ?? fail("Not signed in");
  if (route === "GET /auth") return userView(me);

  const allow = (...roles: Role[]) => {
    if (!roles.includes(me.role) && me.role !== "ADMIN") fail(`Your role (${me.role}) can't do this`);
  };
  const now = () => new Date().toISOString();
  const newId = (kind: string) => `${kind}-new-${s.nextId++}`;
  const log = (r: StoredRecord, type: RecordEventType, detail: string | null = null) =>
    s.events.push({ id: newId("ev"), recordId: r.id, stage: r.stage, type, actor: me.email, detail, createdAt: now() });
  const view = (r: StoredRecord): ManufacturingRecord => ({
    ...r, batch: s.batches.find((b) => b.id === r.batchId), equipment: s.equipment.find((e) => e.id === r.equipmentId) ?? null,
    anomalies: anomaliesOf(r), events: s.events.filter((e) => e.recordId === r.id),
  });
  const pageOf = <T extends { createdAt: string }, U>(rows: T[], show: (row: T) => U) => {
    const page = Number(params.get("page")) || 1;
    const pageSize = Number(params.get("pageSize")) || 20;
    const ordered = [...rows].reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { items: ordered.slice((page - 1) * pageSize, page * pageSize).map(show), total: rows.length, page, pageSize };
  };
  const text = (key: string) => (typeof body[key] === "string" && (body[key] as string).trim()) || fail(`${key} is required`);
  /** What AnchorRegistry.coSignAnchor does: only the exact proposed content can be made permanent. */
  const coSignOnChain = async (id: string, currentHash: string, proposedBy: string | null) => {
    allow("AUDITOR");
    if (me.email === proposedBy) fail("You proposed this anchor - a different reviewer must independently co-sign it");
    const entry = s.chain[id] ?? fail("No pending anchor proposal for this record");
    if (entry.anchored) return { contentHash: currentHash, alreadyAnchored: true };
    if (entry.pending !== currentHash) fail("The pending on-chain proposal does not match the current content");
    Object.assign(entry, { anchored: currentHash, pending: null, at: now(), tx: await hash(["tx", id, now()]) });
    return { contentHash: currentHash, txHash: entry.tx, alreadyAnchored: false };
  };

  if (parts[0] === "users") {
    allow();
    if (method === "GET") return s.users;
    if (s.users.some((u) => u.email === text("email"))) return fail("A record with this value already exists");
    const user: StoredUser = { id: newId("user"), email: text("email"), name: text("name"), role: body.role as Role, createdAt: now() };
    s.passwords[user.id] = text("password");
    s.users.push(user);
    return user;
  }

  if (parts[0] === "batches") {
    const count = (b: Batch) => ({ ...b, _count: { records: s.records.filter((r) => r.batchId === b.id).length } });
    if (method === "POST") {
      allow("OPERATOR");
      if (s.batches.some((b) => b.batchNumber === text("batchNumber"))) return fail("A record with this value already exists");
      if (!(Number(body.plannedQuantity) > 0)) return fail("plannedQuantity must be more than 0");
      const batch: Batch = { id: newId("batch"), batchNumber: text("batchNumber"), product: text("product"), plannedQuantity: Number(body.plannedQuantity), createdAt: now() };
      s.batches.push(batch);
      return batch;
    }
    if (!parts[1]) return pageOf(s.batches, count);
    const batch = s.batches.find((b) => b.id === parts[1]) ?? fail("Batch not found");
    return { ...count(batch), records: s.records.filter((r) => r.batchId === batch.id).map(view) };
  }

  if (parts[0] === "equipment") {
    if (!parts[1]) {
      if (method === "GET") return [...s.equipment].sort((a, b) => a.code.localeCompare(b.code));
      allow("OPERATOR");
      if (s.equipment.some((e) => e.code === text("code"))) return fail("A record with this value already exists");
      const equipment: Equipment = { id: newId("eq"), code: text("code"), name: text("name"), type: text("type"), status: "ACTIVE" };
      s.equipment.push(equipment);
      return equipment;
    }
    if (parts[1] === "pending-cosign") {
      const items = s.calibrations.filter((c) => c.anchorProposedAt && !c.anchoredAt && c.anchorProposedBy !== me.email)
        .map((c) => ({ ...c, equipment: s.equipment.find((e) => e.id === c.equipmentId) }));
      return { count: items.length, items };
    }
    const equipment = s.equipment.find((e) => e.id === parts[1]) ?? fail("Equipment not found");
    if (parts[2] === "status") {
      allow("OPERATOR");
      equipment.status = body.status as Equipment["status"];
      return equipment;
    }
    if (parts[2] === "calibrations") {
      return s.calibrations.filter((c) => c.equipmentId === equipment.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    if (parts[2] === "calibrate") {
      allow("OPERATOR");
      const calibration: EquipmentCalibration = {
        id: newId("cal"), equipmentId: equipment.id, certificateNumber: text("certificateNumber"), technician: text("technician"),
        calibratedAt: text("calibratedAt"), nextDueAt: text("nextDueAt"), contentHash: null, anchorProposedAt: now(),
        anchorProposedBy: me.email, anchorCoSignedBy: null, anchoredTxHash: null, anchoredAt: null, createdAt: now(),
      };
      calibration.contentHash = await hash(calibrationContent(calibration));
      s.chain[calibration.id] = { pending: calibration.contentHash, anchored: null, at: null, tx: null };
      s.calibrations.push(calibration);
      equipment.status = "MAINTENANCE";
      return calibration;
    }
    const calibration = s.calibrations.find((c) => c.id === parts[3] && c.equipmentId === equipment.id) ?? fail("Calibration not found");
    const currentHash = await hash(calibrationContent(calibration));
    const entry = s.chain[calibration.id];
    if (parts[4] === "verify") {
      if (!entry.anchored) return fail("Calibration has not been anchored yet");
      return { calibrationId: calibration.id, anchored: true, matches: entry.anchored === currentHash, anchoredAt: entry.at, anchoredHash: entry.anchored, currentHash };
    }
    if (parts[4] !== "cosign") return fail("Already proposed - awaiting an independent Auditor co-signature");
    if (service === "audit") return { calibrationId: calibration.id, ...(await coSignOnChain(calibration.id, currentHash, calibration.anchorProposedBy)) };
    allow("AUDITOR");
    if (entry.anchored !== currentHash) return fail("Not yet anchored on-chain with the expected content");
    Object.assign(calibration, { anchoredTxHash: entry.tx, anchoredAt: entry.at, anchorCoSignedBy: me.email });
    equipment.status = "ACTIVE";
    return calibration;
  }

  if (parts[0] === "analytics") return summary(s);

  if (parts[0] !== "records") return fail("Not found");
  if (!parts[1]) {
    if (method === "GET") return pageOf(s.records, view);
    allow("OPERATOR");
    const equipment = s.equipment.find((e) => e.id === body.equipmentId);
    if (body.equipmentId && !equipment) return fail("Unknown equipmentId");
    if (equipment && equipment.status !== "ACTIVE") return fail(`Equipment ${equipment.code} is not ACTIVE (currently ${equipment.status})`);
    const record: StoredRecord = {
      id: newId("rec"), batchId: text("batchId"), equipmentId: equipment?.id ?? null, stage: text("stage"),
      content: body.content as RecordContent, status: "DRAFT", contentHash: null, anchoredSnapshot: null, anchoredTxHash: null,
      anchoredAt: null, anchorProposedAt: null, anchorProposedBy: null, anchorCoSignedBy: null, submittedAt: null,
      reviewedAt: null, reviewedBy: null, rejectionReason: null, createdAt: now(), updatedAt: now(),
    };
    s.records.push(record);
    log(record, "CREATED");
    return view(record);
  }
  if (parts[1] === "pending-cosign") {
    const items = s.records.filter((r) => r.status === "APPROVED" && r.anchorProposedAt && r.anchorProposedBy !== me.email).map(view);
    return { count: items.length, items };
  }

  const record = s.records.find((r) => r.id === parts[1]) ?? fail("Record not found");
  const entry = s.chain[record.id];
  const mustBe = (status: RecordStatus, action: string) => {
    if (record.status !== status) fail(`Cannot ${action} a record with status ${record.status}`);
  };
  const propose = async () => {
    s.chain[record.id] = { pending: await hash(snapshotOf(record)), anchored: null, at: null, tx: null };
    Object.assign(record, { anchorProposedAt: now(), anchorProposedBy: record.reviewedBy });
    log(record, "ANCHOR_PROPOSED");
  };

  if (method === "PATCH") {
    allow("OPERATOR");
    if (record.status === "SUBMITTED" || record.status === "APPROVED") fail(`Cannot edit a record with status ${record.status}`);
    // An anchored record stays anchored: the edit is caught by checking it against the chain.
    log(record, record.status === "ANCHORED" ? "MODIFIED_AFTER_ANCHOR" : record.status === "REJECTED" ? "REVISED" : "EDITED");
    record.content = body.content as RecordContent;
    record.equipmentId = (body.equipmentId as string | null) ?? record.equipmentId;
    if (record.status !== "ANCHORED") Object.assign(record, { status: "DRAFT", rejectionReason: null });
    record.updatedAt = now();
    return view(record);
  }
  switch (parts[2]) {
    case undefined:
      return view(record);
    case "submit":
      allow("OPERATOR");
      mustBe("DRAFT", "submit");
      Object.assign(record, { status: "SUBMITTED", submittedAt: now() });
      log(record, "SUBMITTED");
      return view(record);
    case "approve":
      allow("QA_MANAGER");
      mustBe("SUBMITTED", "approve");
      Object.assign(record, { status: "APPROVED", reviewedAt: now(), reviewedBy: me.email, rejectionReason: null });
      log(record, "APPROVED");
      await propose();
      return view(record);
    case "reject":
      allow("QA_MANAGER");
      mustBe("SUBMITTED", "reject");
      Object.assign(record, { status: "REJECTED", reviewedAt: now(), reviewedBy: me.email, rejectionReason: text("reason") });
      log(record, "REJECTED", record.rejectionReason);
      return view(record);
    case "anchor":
      return fail("Anchor already proposed - awaiting an independent Auditor co-signature");
    case "cosign":
      return coSignOnChain(record.id, await hash(snapshotOf(record)), record.anchorProposedBy);
    case "anchor-cosign":
      allow("AUDITOR");
      if (record.status !== "APPROVED") fail("No pending anchor proposal for this record");
      if (!entry?.anchored || entry.anchored !== (await hash(snapshotOf(record)))) fail("Not yet anchored on-chain with the expected content");
      Object.assign(record, {
        status: "ANCHORED", contentHash: entry.anchored, anchoredSnapshot: structuredClone(snapshotOf(record)),
        anchoredTxHash: entry.tx, anchoredAt: entry.at, anchorCoSignedBy: me.email,
      });
      log(record, "ANCHORED", entry.tx);
      return view(record);
    case "verify": {
      mustBe("ANCHORED", "verify");
      const currentHash = await hash(snapshotOf(record));
      return {
        recordId: record.id, anchored: true, matches: currentHash === entry.anchored, anchoredAt: entry.at,
        anchoredHash: entry.anchored, currentHash, anchoredSnapshot: record.anchoredSnapshot, currentSnapshot: snapshotOf(record),
      };
    }
    case "anomaly-findings":
      return { recordId: record.id, findings: anomaliesOf(record).map((a) => ({ ...a, anchored: Boolean(entry?.anchored), anchoredAt: entry?.at ?? null })) };
    default:
      return fail("Not found");
  }
}

async function summary(s: State): Promise<AnalyticsSummary> {
  const statusBreakdown: Record<RecordStatus, number> = { DRAFT: 0, SUBMITTED: 0, APPROVED: 0, ANCHORED: 0, REJECTED: 0 };
  for (const r of s.records) statusBreakdown[r.status]++;
  const anchored = s.records.filter((r) => r.status === "ANCHORED");
  const checks = await Promise.all(anchored.map(async (r) => (await hash(snapshotOf(r))) === s.chain[r.id].anchored));
  const passed = checks.filter(Boolean).length;
  const minutes = s.records.filter((r) => r.submittedAt && r.reviewedAt)
    .map((r) => (new Date(r.reviewedAt!).getTime() - new Date(r.submittedAt!).getTime()) / 60_000);
  const equipmentStatus = { active: 0, overdue: 0, pendingCoSign: 0, retired: 0 };
  for (const e of s.equipment) {
    const latest = s.calibrations.filter((c) => c.equipmentId === e.id).sort((a, b) => b.calibratedAt.localeCompare(a.calibratedAt))[0];
    if (e.status === "RETIRED") equipmentStatus.retired++;
    else if (latest && !latest.anchoredAt) equipmentStatus.pendingCoSign++;
    else if (!latest || new Date(latest.nextDueAt) < new Date()) equipmentStatus.overdue++;
    else equipmentStatus.active++;
  }
  return {
    totalBatches: s.batches.length, totalRecords: s.records.length, statusBreakdown,
    verification: { checked: checks.length, passed, passRatePercent: checks.length ? Math.round((passed / checks.length) * 1000) / 10 : null },
    averageApprovalTimeMinutes: minutes.length ? Math.round((minutes.reduce((a, b) => a + b, 0) / minutes.length) * 10) / 10 : null,
    anomalyCount: s.records.filter((r) => anomaliesOf(r).length > 0).length,
    pendingCoSignatures: { records: statusBreakdown.APPROVED, equipmentCalibrations: equipmentStatus.pendingCoSign },
    equipmentStatus,
  };
}
