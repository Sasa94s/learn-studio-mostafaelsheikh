/**
 * Where each media file can be read from, keyed by SHA-256. A timeline clip keeps pointing at the
 * same LocalMediaRef (mediaId + sha256); saving it in the cloud only adds a location here. The
 * index holds no secrets (provider, connection id, remote id), and it stays on this device.
 */

import type { CloudMediaLocation, MediaLocations } from "@/types/cloud";
import { isSha256Hex } from "./crypto";

export const LOCATIONS_KEY = "me_learn_studio_media_locations_v1";

export type LocationIndex = Record<string, CloudMediaLocation[]>;

export function parseLocationIndex(raw: string | null): LocationIndex {
  if (!raw) return {};
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return {};
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const out: LocationIndex = {};
  for (const [sha, list] of Object.entries(data as Record<string, unknown>)) {
    if (!isSha256Hex(sha) || !Array.isArray(list)) continue;
    const valid = list.filter(
      (l): l is CloudMediaLocation =>
        !!l &&
        typeof l === "object" &&
        (l as CloudMediaLocation).sha256 === sha &&
        typeof (l as CloudMediaLocation).connectionId === "string" &&
        typeof (l as CloudMediaLocation).remoteId === "string" &&
        typeof (l as CloudMediaLocation).provider === "string"
    );
    if (valid.length) out[sha] = valid;
  }
  return out;
}

/** Adds or replaces the copy in that connection; one copy per file per connection. */
export function addLocation(index: LocationIndex, location: CloudMediaLocation): LocationIndex {
  const others = (index[location.sha256] ?? []).filter((l) => l.connectionId !== location.connectionId);
  return { ...index, [location.sha256]: [...others, location] };
}

export function removeLocation(index: LocationIndex, sha256: string, connectionId: string): LocationIndex {
  const rest = (index[sha256] ?? []).filter((l) => l.connectionId !== connectionId);
  const next = { ...index };
  if (rest.length) next[sha256] = rest;
  else delete next[sha256];
  return next;
}

/** Forgets every copy kept in a connection that was removed (the files stay in the user's cloud). */
export function forgetConnection(index: LocationIndex, connectionId: string): LocationIndex {
  const next: LocationIndex = {};
  for (const [sha, list] of Object.entries(index)) {
    const rest = list.filter((l) => l.connectionId !== connectionId);
    if (rest.length) next[sha] = rest;
  }
  return next;
}

export function locationsFor(index: LocationIndex, sha256: string, onDevice: boolean): MediaLocations {
  return { sha256, onDevice, cloud: index[sha256] ?? [] };
}

export class LocationStore {
  constructor(private readonly storage: Pick<Storage, "getItem" | "setItem">) {}

  read(): LocationIndex {
    return parseLocationIndex(this.storage.getItem(LOCATIONS_KEY));
  }

  write(index: LocationIndex): LocationIndex {
    this.storage.setItem(LOCATIONS_KEY, JSON.stringify(index));
    return index;
  }

  add(location: CloudMediaLocation): LocationIndex {
    return this.write(addLocation(this.read(), location));
  }

  remove(sha256: string, connectionId: string): LocationIndex {
    return this.write(removeLocation(this.read(), sha256, connectionId));
  }

  forgetConnection(connectionId: string): LocationIndex {
    return this.write(forgetConnection(this.read(), connectionId));
  }
}
