// API test of GET /api/devices/:id/bridge with the session, Prisma and audit log mocked.
import JSZip from "jszip";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  device: null as Record<string, unknown> | null,
  updates: [] as { where: unknown; data: Record<string, unknown> }[],
  audits: [] as Record<string, unknown>[],
}));

vi.mock("@yghr/db", () => ({
  Prisma: { PrismaClientKnownRequestError: class extends Error {} },
  prisma: {
    device: {
      findFirst: vi.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
        db.device && db.device.id === where.id && db.device.organizationId === where.organizationId ? { ...db.device } : null),
      update: vi.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
        db.updates.push(args);
        Object.assign(db.device!, args.data);
        return db.device;
      }),
    },
    errorEvent: { create: vi.fn() },
  },
}));
vi.mock("@/server/context", () => ({
  getSession: vi.fn(async () => ({ userId: "u-rh", role: "RH", org: { id: "org-1", blocked: false, features: ["devices"] } })),
  canDo: () => true,
}));
vi.mock("@/server/audit", () => ({ audit: vi.fn(async (e: Record<string, unknown>) => void db.audits.push(e)) }));

const { GET } = await import("@/app/api/devices/[id]/bridge/route");

const call = (id: string) => GET(new NextRequest(`https://yghr.test/api/devices/${id}/bridge`), { params: Promise.resolve({ id }) });

beforeEach(() => {
  process.env.APP_URL = "https://rh.clinique.test";
  db.updates = [];
  db.audits = [];
  db.device = { id: "dev-1", organizationId: "org-1", name: "Pointeuse entrée", mode: "BRIDGE", serialNumber: "A2MC000000001", ip: "192.168.1.10", port: 4370, bridgeToken: null };
});

describe("GET /api/devices/:id/bridge", () => {
  it("returns a zip whose config.json carries the device serial number, IP and server", async () => {
    const res = await call("dev-1");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const folder = "pointeuse-pointeuse-entree-A2MC000000001";
    const config = JSON.parse(await zip.file(`${folder}/config.json`)!.async("string"));
    expect(config).toMatchObject({ serialNumber: "A2MC000000001", deviceIp: "192.168.1.10", devicePort: 4370, serverUrl: "https://rh.clinique.test" });
    expect(config.token).toBe(db.device!.bridgeToken);
    for (const f of ["bridge.js", "package.json", "installer.bat", "installer.ps1", "desinstaller.bat", "desinstaller.ps1", "lancer.bat", "LISEZMOI.txt"]) expect(zip.file(`${folder}/${f}`), f).not.toBeNull();
    expect(await zip.file(`${folder}/installer.bat`)!.async("string")).toContain("\r\n");
  });

  it("creates the key once and reuses it on the next download, with an audit entry each time", async () => {
    const first = JSON.parse(await (await JSZip.loadAsync(await (await call("dev-1")).arrayBuffer())).file(/config\.json$/)[0]!.async("string"));
    const second = JSON.parse(await (await JSZip.loadAsync(await (await call("dev-1")).arrayBuffer())).file(/config\.json$/)[0]!.async("string"));
    expect(first.token).toBeTruthy();
    expect(second.token).toBe(first.token);
    expect(db.updates).toHaveLength(1);
    expect(db.audits).toHaveLength(2);
    expect(db.audits[0]).toMatchObject({ action: "EXPORT", entity: "DEVICE", entityId: "dev-1", organizationId: "org-1" });
  });

  it("404 for a device of another organisation", async () => {
    db.device!.organizationId = "org-2";
    expect((await call("dev-1")).status).toBe(404);
  });

  it("400 without serial number or without IP", async () => {
    db.device!.serialNumber = null;
    expect((await call("dev-1")).status).toBe(400);
    db.device!.serialNumber = "A2MC000000001";
    db.device!.ip = null;
    expect((await call("dev-1")).status).toBe(400);
    expect(db.audits).toHaveLength(0);
  });
});
