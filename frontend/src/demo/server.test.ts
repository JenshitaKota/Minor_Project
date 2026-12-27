import { beforeEach, describe, expect, it, vi } from "vitest";

vi.stubEnv("VITE_DEMO", "true");
const { api, auditApi } = await import("../api");
const { resetDemo } = await import("./server");

const signIn = async (who: string) => {
  await api.login(`${who}@pharmachain.demo`, "demo1234");
  await auditApi.login(`${who}@pharmachain.demo`, "demo1234").catch(() => {});
};

describe("demo server", () => {
  beforeEach(resetDemo);

  it("needs a correct sign-in", async () => {
    await expect(api.me()).rejects.toThrow("Not signed in");
    await expect(api.login("qa@pharmachain.demo", "wrong")).rejects.toThrow("Invalid email or password");
    await signIn("qa");
    expect((await api.me()).role).toBe("QA_MANAGER");
  });

  it("starts with sample records that all pass verification", async () => {
    await signIn("admin");
    const { verification, pendingCoSignatures } = await api.getAnalyticsSummary();
    expect(verification).toEqual({ checked: 3, passed: 3, passRatePercent: 100 });
    expect(pendingCoSignatures).toEqual({ records: 1, equipmentCalibrations: 1 });
  });

  it("catches an edit made after anchoring, also on the public page", async () => {
    await signIn("operator");
    const record = await api.getRecord("rec-11");
    expect((await api.verify(record.id)).matches).toBe(true);
    await api.updateContent(record.id, { ...record.content, netWeightKg: 44.6 });
    expect((await api.verify(record.id)).matches).toBe(false);
    const { records } = await api.publicVerifyBatch("PCM-2026-014");
    expect(records.map((r) => r.matches)).toEqual([false, true, null]);
    await api.updateContent(record.id, record.content);
    expect((await api.verify(record.id)).matches).toBe(true);
  });

  it("takes a record from draft to anchored with two different people", async () => {
    await signIn("operator");
    const { id } = await api.createRecord("batch-3", "Coating", null, { operator: "A", observedQuantity: 5 });
    await api.submit(id);
    await expect(api.approve(id)).rejects.toThrow("can't do this");

    await signIn("qa");
    expect((await api.approve(id)).status).toBe("APPROVED");
    await expect(auditApi.cosignRecord(id)).rejects.toThrow();

    await signIn("auditor");
    await expect(api.anchorCoSign(id)).rejects.toThrow("Not yet anchored");
    await auditApi.cosignRecord(id);
    const anchored = await api.anchorCoSign(id);
    expect(anchored).toMatchObject({ status: "ANCHORED", anchorProposedBy: "qa@pharmachain.demo", anchorCoSignedBy: "auditor@pharmachain.demo" });
    expect(anchored.anomalies.map((a) => a.id)).toContain("fast-approval");
    expect((await api.verify(id)).matches).toBe(true);
  });

  it("does not let one person propose and co-sign, even an Admin", async () => {
    await signIn("admin");
    await api.approve("rec-22");
    await expect(auditApi.cosignRecord("rec-22")).rejects.toThrow("different reviewer");
  });

  it("keeps equipment out of use until its calibration is co-signed", async () => {
    await signIn("operator");
    await expect(api.createRecord("batch-1", "Coating", "eq-3", {})).rejects.toThrow("not ACTIVE");
    await signIn("auditor");
    await auditApi.cosignCalibration("eq-3", "cal-3");
    await api.coSignCalibration("eq-3", "cal-3");
    expect((await api.listEquipment()).find((e) => e.id === "eq-3")?.status).toBe("ACTIVE");
  });
});
