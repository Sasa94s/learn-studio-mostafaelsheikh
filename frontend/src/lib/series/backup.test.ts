import { describe, expect, it } from "vitest";
import type { CloudConnector } from "@/lib/cloud/connector";
import { addPart, createSeries } from "./series";
import { backupFileName, backupIsOn, backupWith, mergeSeries, restoreWith } from "./backup";
import type { Series } from "@/types/series";

const NOW = Date.parse("2027-01-01T12:00:00Z");

/** A stand-in cloud shared by two stand-in devices: files by name, in memory. Never a real account. */
function standInCloud() {
  const files = new Map<string, Blob>();
  const connector: CloudConnector = {
    async upload() {
      throw new Error("not used for backups");
    },
    async download() {
      throw new Error("not used for backups");
    },
    async remove() {},
    async check() {
      return {};
    },
    async putNamed(name, blob) {
      files.set(name, blob);
      return { remoteId: `id-${name}`, remotePath: `Learn Studio/backups/${name}` };
    },
    async getNamed(name) {
      return files.get(name) ?? null;
    },
  };
  return { connector, files };
}

const target = { connectionId: "conn-1", provider: "dropbox" as const };

function oneSeries(name: string, title: string, at: string): Series {
  return addPart(createSeries(name, at), { title, project: null }, at);
}

describe("series backup", () => {
  it("is off until the user turns it on for this user", () => {
    const store = { getItem: (k: string) => (k === "learn-studio.series-backup-on.v1.u1" ? "on" : null) } as Pick<Storage, "getItem">;
    expect(backupIsOn("u1", store)).toBe(true);
    expect(backupIsOn("u2", store)).toBe(false);
    expect(backupIsOn("u1", undefined)).toBe(false);
  });

  it("names the file the same for one account and differently for another, without the account id in it", async () => {
    const a = await backupFileName("user-abc");
    expect(a).toBe(await backupFileName("user-abc"));
    expect(a).not.toBe(await backupFileName("user-xyz"));
    expect(a).toMatch(/^series-[0-9a-f]{64}\.json$/);
    expect(a).not.toContain("user-abc");
  });

  it("two devices of one account: the first backs up, the second restores the same series", async () => {
    const cloud = standInCloud();
    const name = await backupFileName("account-1");
    const deviceA = [oneSeries("Learn SQL", "Joins", "2027-01-01T10:00:00.000Z")];
    const record = await backupWith(cloud.connector, target, name, deviceA, NOW);
    expect(record.savedAt).toBe("2027-01-01T12:00:00.000Z");
    expect(cloud.files.size).toBe(1);
    // Device B has nothing yet, and gets the series by name alone.
    expect(await restoreWith(cloud.connector, name, [])).toEqual(deviceA);
  });

  it("a second backup replaces the first under the same name", async () => {
    const cloud = standInCloud();
    const name = await backupFileName("account-1");
    await backupWith(cloud.connector, target, name, [oneSeries("Old", "o", "2027-01-01T10:00:00.000Z")], NOW);
    await backupWith(cloud.connector, target, name, [oneSeries("New", "n", "2027-01-01T11:00:00.000Z")], NOW);
    expect(cloud.files.size).toBe(1);
    expect((await restoreWith(cloud.connector, name, []))[0].name).toBe("New");
  });

  it("says so when there is no backup yet", async () => {
    const cloud = standInCloud();
    await expect(restoreWith(cloud.connector, await backupFileName("nobody"), [])).rejects.toThrow("no backup");
  });

  it("refuses a file that is not a series backup, and leaves this device unchanged", async () => {
    const cloud = standInCloud();
    const name = await backupFileName("account-1");
    cloud.files.set(name, new Blob(["{}"], { type: "application/json" }));
    await expect(restoreWith(cloud.connector, name, [])).rejects.toThrow("not a series backup");
  });

  it("a cloud without named files cannot back up", async () => {
    const bare = { ...standInCloud().connector, putNamed: undefined, getNamed: undefined };
    await expect(backupWith(bare, target, "x.json", [], NOW)).rejects.toThrow("cannot keep a named backup");
  });
});

describe("merging a backup into this device", () => {
  it("keeps series from both sides and the newer edit of a series on both", () => {
    const shared = oneSeries("Shared", "old", "2027-01-01T10:00:00.000Z");
    const newer = { ...shared, name: "Shared, edited", updatedAt: "2027-01-01T11:00:00.000Z" };
    const onlyHere = oneSeries("Here", "h", "2027-01-01T09:00:00.000Z");
    const onlyThere = oneSeries("There", "t", "2027-01-01T09:00:00.000Z");
    const merged = mergeSeries([shared, onlyHere], [newer, onlyThere]);
    expect(merged.map((s) => s.name)).toEqual(["Shared, edited", "Here", "There"]);
  });

  it("keeps this device's copy when it was edited later", () => {
    const remote = oneSeries("Shared", "remote", "2027-01-01T10:00:00.000Z");
    const local = { ...remote, name: "Local later", updatedAt: "2027-01-01T12:00:00.000Z" };
    expect(mergeSeries([local], [remote])[0].name).toBe("Local later");
  });
});
