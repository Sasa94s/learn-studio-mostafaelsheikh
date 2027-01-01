import { describe, expect, it } from "vitest";
import type { CloudConnector } from "@/lib/cloud/connector";
import { createSeries, addPart } from "./series";
import { backupIsOn, backupWith, mergeSeries, restoreWith } from "./backup";
import type { Series } from "@/types/series";

const NOW = Date.parse("2027-01-01T12:00:00Z");

/** A stand-in cloud: holds files in memory, never the user's real account. */
function fakeCloud() {
  const files = new Map<string, Blob>();
  const connector: CloudConnector = {
    async upload({ blob, sha256 }) {
      files.set(sha256, blob);
      return { remoteId: `id-${sha256}`, remotePath: `/Learn Studio/series/${sha256}.json` };
    },
    async download(location) {
      const blob = files.get(location.sha256);
      if (!blob) throw new Error("not found");
      return blob;
    },
    async remove() {},
    async check() {
      return {};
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

  it("sends the series as one file and restores it to the same list", async () => {
    const cloud = fakeCloud();
    const list = [oneSeries("Learn SQL", "Joins", "2027-01-01T10:00:00.000Z")];
    const record = await backupWith(cloud.connector, target, list, NOW);
    expect(record.connectionId).toBe("conn-1");
    expect(record.savedAt).toBe("2027-01-01T12:00:00.000Z");
    expect(cloud.files.size).toBe(1);
    expect(await restoreWith(cloud.connector, record, [])).toEqual(list);
  });

  it("refuses a file whose hash does not match the record", async () => {
    const cloud = fakeCloud();
    const record = await backupWith(cloud.connector, target, [oneSeries("A", "a", "2027-01-01T10:00:00.000Z")], NOW);
    cloud.files.set(record.sha256, new Blob(["tampered"]));
    await expect(restoreWith(cloud.connector, record, [])).rejects.toThrow("does not match");
  });

  it("refuses a file that is not a series backup", async () => {
    const cloud = fakeCloud();
    const record = await backupWith(cloud.connector, target, [], NOW);
    // A file with the right name but other contents: its hash is the record's, so only the content check catches it.
    const other = new Blob(["{}"], { type: "application/json" });
    const { sha256OfBlob } = await import("@/lib/cloud/crypto");
    const fake = { ...record, sha256: await sha256OfBlob(other) };
    cloud.files.set(fake.sha256, other);
    await expect(restoreWith(cloud.connector, fake, [])).rejects.toThrow("not a series backup");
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
