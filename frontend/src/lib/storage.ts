import { BlueprintPreset } from "@/types/blueprint";
import { Course, ProjectSubmissionRecord } from "@/types/course";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "./defaults";
import { normalizePreset } from "./blueprint/schema";
import type { StudioUser } from "@/types/auth";
import type { AvatarProfile } from "@/types/avatar";
import { hasPermission } from "./auth";
import { assertPublishable, isPrivateAvatarId, splitPrivate, validatePrivateAvatar } from "./avatars/privateAvatars";
import { devicePrivateAvatarStore } from "./avatars/privateStore";
import { mergeWithKit, normalizeAvatar, validateAvatar } from "./avatars/library";
import type { FontAsset } from "@/types/typography";
import { mergeWithBuiltIns, validateFont } from "./typography/fonts";
import type { VoiceModelVersion } from "@/types/persona";
import { validateVoiceModel } from "./avatars/persona";
import type { MediaItem } from "@/types/media";
import { assertSavableItem, sortItems } from "./media/bin";
import { LocalReviewStore, REVIEWS_KEY, type ReviewStore } from "./review/store";

const PRESETS_KEY = "me_learn_studio_presets_v1";
const COURSES_KEY = "me_learn_studio_courses_v1";
const SUBMISSIONS_KEY = "me_learn_studio_submissions_v1";
const AVATARS_KEY = "me_learn_studio_avatars_v1";
const FONTS_KEY = "me_learn_studio_fonts_v1";
const VOICES_KEY = "me_learn_studio_voice_models_v1";
const MEDIA_KEY = "me_learn_studio_media_items_v1";

export interface StudioRepository {
  listPresets(): Promise<BlueprintPreset[]>;
  savePreset(preset: BlueprintPreset): Promise<BlueprintPreset[]>;
  deletePreset(id: string): Promise<BlueprintPreset[]>;
  listCourses(): Promise<Course[]>;
  saveCourse(course: Course): Promise<Course[]>;
  listSubmissions(): Promise<ProjectSubmissionRecord[]>;
  saveSubmission(record: ProjectSubmissionRecord): Promise<ProjectSubmissionRecord[]>;
  /** Kit originals (read-only) first, then the owner's custom avatars. */
  listAvatars(): Promise<AvatarProfile[]>;
  saveAvatar(avatar: AvatarProfile): Promise<AvatarProfile[]>;
  deleteAvatar(id: string): Promise<AvatarProfile[]>;
  /** The owner's private avatars and their archive. Owner only; others get []. */
  listPrivateAvatars(): Promise<AvatarProfile[]>;
  /** Writes all of them or none, so an edit never lands without its earlier version. */
  savePrivateAvatars(avatars: AvatarProfile[]): Promise<AvatarProfile[]>;
  /** Deletes one for good. */
  deletePrivateAvatar(id: string): Promise<AvatarProfile[]>;
  /** Brand and catalog fonts (read-only) first, then fonts the team added. */
  listFonts(): Promise<FontAsset[]>;
  saveFont(font: FontAsset): Promise<FontAsset[]>;
  deleteFont(id: string): Promise<FontAsset[]>;
  /** Versions of the owner's own voice (metadata and consent only). Owner only; others get []. */
  listVoiceModels(): Promise<VoiceModelVersion[]>;
  saveVoiceModel(voice: VoiceModelVersion): Promise<VoiceModelVersion[]>;
  deleteVoiceModel(id: string): Promise<VoiceModelVersion[]>;
  /**
   * Media bin and library records (metadata only; the files stay on this device). Every
   * project's items and the library, newest first. Staff only; others get [].
   */
  listMediaItems(): Promise<MediaItem[]>;
  saveMediaItem(item: MediaItem): Promise<MediaItem[]>;
  deleteMediaItem(id: string): Promise<MediaItem[]>;
  resetDemoData(): Promise<void>;
  /** Review comments, links and verdicts; missing where the storage has none yet (FastAPI). */
  reviews?: ReviewStore;
}

/** Throws with the reasons an avatar can't be saved (kit original, blue/purple wardrobe, ...). */
export function assertSavableAvatar(avatar: AvatarProfile): AvatarProfile {
  if (isPrivateAvatarId(avatar.id)) throw new Error("A private avatar cannot go into the shared avatar library.");
  const clean = normalizeAvatar(avatar);
  const problems = validateAvatar(clean);
  if (problems.length) throw new Error(problems.join(" "));
  return { ...clean, updatedAt: new Date().toISOString() };
}

/** Throws with the reasons a private avatar can't be saved. Keeps its times, which order the archive. */
export function assertSavablePrivateAvatar(avatar: AvatarProfile): AvatarProfile {
  const clean = JSON.parse(JSON.stringify(normalizeAvatar(avatar))) as AvatarProfile;
  const problems = validatePrivateAvatar(clean);
  if (problems.length) throw new Error(problems.join(" "));
  return clean;
}

/** The preset vault is shared with the team, so a preset that uses a private avatar stays in the owner's project. */
export function assertSharablePreset(preset: BlueprintPreset): BlueprintPreset {
  try {
    assertPublishable(preset);
  } catch {
    throw new Error("This preset uses a private avatar, so it cannot go into the shared preset vault. It stays in your project.");
  }
  return preset;
}

/** Current ones first, then the archive. */
export function sortPrivate(list: AvatarProfile[]): AvatarProfile[] {
  const { current, archived } = splitPrivate(list.map(normalizeAvatar));
  return [...current, ...archived];
}

/** Throws with the reasons a font can't be saved (built-in, link host not allowed, not a font file, ...). */
export function assertSavableFont(font: FontAsset): FontAsset {
  const clean = JSON.parse(JSON.stringify({ ...font, locked: false })) as FontAsset;
  const problems = validateFont(clean);
  if (problems.length) throw new Error(problems.join(" "));
  return { ...clean, updatedAt: new Date().toISOString() };
}

/** Throws with the reasons a voice version can't be saved (no consent, no model file, ...). */
export function assertSavableVoiceModel(voice: VoiceModelVersion): VoiceModelVersion {
  const clean = JSON.parse(JSON.stringify(voice)) as VoiceModelVersion;
  const problems = validateVoiceModel(clean);
  if (problems.length) throw new Error(problems.join(" "));
  return clean;
}

export function sortVoiceModels(list: VoiceModelVersion[]): VoiceModelVersion[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

class LocalStorageRepository implements StudioRepository {
  reviews: ReviewStore = new LocalReviewStore();
  private privateAvatars = devicePrivateAvatarStore();

  constructor(private user: StudioUser) {}

  private read<T>(key: string, fallback: T): T {
    if (typeof window === "undefined") return fallback;
    try {
      const raw = window.localStorage.getItem(key);
      if (!raw) {
        window.localStorage.setItem(key, JSON.stringify(fallback));
        return fallback;
      }
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  private write<T>(key: string, value: T): void {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(key, JSON.stringify(value));
  }

  async listPresets(): Promise<BlueprintPreset[]> {
    // Older saves may miss newer fields; fill them and re-apply guardrails on every read.
    return this.read(PRESETS_KEY, DEFAULT_PRESETS).map((p) => normalizePreset(p, DEFAULT_PRESETS[0]));
  }

  async savePreset(input: BlueprintPreset): Promise<BlueprintPreset[]> {
    const preset = assertSharablePreset(normalizePreset(input, DEFAULT_PRESETS[0]));
    const all = await this.listPresets();
    const idx = all.findIndex((p) => p.id === preset.id);
    const updated =
      idx >= 0
        ? all.map((p, i) => (i === idx ? { ...preset, updatedAt: new Date().toISOString() } : p))
        : [{ ...preset, updatedAt: new Date().toISOString() }, ...all];
    this.write(PRESETS_KEY, updated);
    return updated;
  }

  async deletePreset(id: string): Promise<BlueprintPreset[]> {
    const all = await this.listPresets();
    const next = all.filter((p) => p.id !== id);
    this.write(PRESETS_KEY, next);
    return next;
  }

  async listCourses(): Promise<Course[]> {
    return this.read(COURSES_KEY, DEFAULT_COURSES);
  }

  async saveCourse(course: Course): Promise<Course[]> {
    const all = await this.listCourses();
    const idx = all.findIndex((c) => c.id === course.id);
    const next =
      idx >= 0
        ? all.map((c, i) => (i === idx ? { ...course, updatedAt: new Date().toISOString() } : c))
        : [{ ...course, updatedAt: new Date().toISOString() }, ...all];
    this.write(COURSES_KEY, next);
    return next;
  }

  async listSubmissions(): Promise<ProjectSubmissionRecord[]> {
    return this.read(SUBMISSIONS_KEY, []);
  }

  async saveSubmission(record: ProjectSubmissionRecord): Promise<ProjectSubmissionRecord[]> {
    const all = await this.listSubmissions();
    const next = [record, ...all];
    this.write(SUBMISSIONS_KEY, next);
    return next;
  }

  async listAvatars(): Promise<AvatarProfile[]> {
    return mergeWithKit(this.read<AvatarProfile[]>(AVATARS_KEY, []));
  }

  async saveAvatar(input: AvatarProfile): Promise<AvatarProfile[]> {
    const avatar = assertSavableAvatar(input);
    const stored = this.read<AvatarProfile[]>(AVATARS_KEY, []).filter((a) => a.id !== avatar.id);
    try {
      this.write(AVATARS_KEY, [avatar, ...stored]);
    } catch {
      throw new Error("This browser's storage is full. Delete an avatar or use a smaller portrait.");
    }
    return this.listAvatars();
  }

  async deleteAvatar(id: string): Promise<AvatarProfile[]> {
    this.write(
      AVATARS_KEY,
      this.read<AvatarProfile[]>(AVATARS_KEY, []).filter((a) => a.id !== id)
    );
    return this.listAvatars();
  }

  private ownsPrivateAvatars(): boolean {
    return hasPermission(this.user.role, "avatar:manage");
  }

  async listPrivateAvatars(): Promise<AvatarProfile[]> {
    return this.ownsPrivateAvatars() ? sortPrivate(await this.privateAvatars.list()) : [];
  }

  async savePrivateAvatars(avatars: AvatarProfile[]): Promise<AvatarProfile[]> {
    if (!this.ownsPrivateAvatars()) throw new Error("Only the owner has private avatars.");
    await this.privateAvatars.put(avatars.map(assertSavablePrivateAvatar));
    return this.listPrivateAvatars();
  }

  async deletePrivateAvatar(id: string): Promise<AvatarProfile[]> {
    if (!this.ownsPrivateAvatars()) throw new Error("Only the owner has private avatars.");
    await this.privateAvatars.remove(id);
    return this.listPrivateAvatars();
  }

  async listFonts(): Promise<FontAsset[]> {
    return mergeWithBuiltIns(this.read<FontAsset[]>(FONTS_KEY, []));
  }

  async saveFont(input: FontAsset): Promise<FontAsset[]> {
    const font = assertSavableFont(input);
    const stored = this.read<FontAsset[]>(FONTS_KEY, []).filter((f) => f.id !== font.id);
    try {
      this.write(FONTS_KEY, [font, ...stored]);
    } catch {
      throw new Error("This browser's storage is full. Delete a font or link to it instead of uploading.");
    }
    return this.listFonts();
  }

  async deleteFont(id: string): Promise<FontAsset[]> {
    this.write(
      FONTS_KEY,
      this.read<FontAsset[]>(FONTS_KEY, []).filter((f) => f.id !== id)
    );
    return this.listFonts();
  }

  async listVoiceModels(): Promise<VoiceModelVersion[]> {
    return sortVoiceModels(this.read<VoiceModelVersion[]>(VOICES_KEY, []));
  }

  async saveVoiceModel(input: VoiceModelVersion): Promise<VoiceModelVersion[]> {
    const voice = assertSavableVoiceModel(input);
    this.write(VOICES_KEY, [voice, ...this.read<VoiceModelVersion[]>(VOICES_KEY, []).filter((v) => v.id !== voice.id)]);
    return this.listVoiceModels();
  }

  async deleteVoiceModel(id: string): Promise<VoiceModelVersion[]> {
    this.write(VOICES_KEY, this.read<VoiceModelVersion[]>(VOICES_KEY, []).filter((v) => v.id !== id));
    return this.listVoiceModels();
  }

  async listMediaItems(): Promise<MediaItem[]> {
    return sortItems(this.read<MediaItem[]>(MEDIA_KEY, []), "recent");
  }

  async saveMediaItem(input: MediaItem): Promise<MediaItem[]> {
    const item = assertSavableItem(input);
    try {
      this.write(MEDIA_KEY, [item, ...this.read<MediaItem[]>(MEDIA_KEY, []).filter((i) => i.id !== item.id)]);
    } catch {
      throw new Error("This browser's storage is full. Delete some media bin items.");
    }
    return this.listMediaItems();
  }

  async deleteMediaItem(id: string): Promise<MediaItem[]> {
    this.write(MEDIA_KEY, this.read<MediaItem[]>(MEDIA_KEY, []).filter((i) => i.id !== id));
    return this.listMediaItems();
  }

  /** The owner's private avatars and their archive are kept: they are not demo data. */
  async resetDemoData(): Promise<void> {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(MEDIA_KEY, JSON.stringify([]));
    window.localStorage.setItem(VOICES_KEY, JSON.stringify([]));
    window.localStorage.setItem(FONTS_KEY, JSON.stringify([]));
    window.localStorage.setItem(AVATARS_KEY, JSON.stringify([]));
    window.localStorage.setItem(PRESETS_KEY, JSON.stringify(DEFAULT_PRESETS));
    window.localStorage.setItem(COURSES_KEY, JSON.stringify(DEFAULT_COURSES));
    window.localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify([]));
    window.localStorage.removeItem(REVIEWS_KEY);
  }
}

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

/**
 * FastAPI storage. With OIDC sign-in the session is an HTTP-only cookie, so requests send
 * credentials. In demo mode the backend's dev_header auth reads the demo user from headers;
 * the backend refuses those headers in production.
 */
export class FastApiRepository implements StudioRepository {
  constructor(private demoUser: StudioUser | null = null) {}

  private async req<T>(path: string, init?: RequestInit): Promise<T> {
    const demo: Record<string, string> = this.demoUser
      ? { "X-Studio-Role": this.demoUser.role, "X-Studio-Email": this.demoUser.email }
      : {};
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      credentials: "include",
      headers: { "Content-Type": "application/json", ...demo, ...(init?.headers || {}) },
    });
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
    return res.json() as Promise<T>;
  }

  listPresets() {
    return this.req<BlueprintPreset[]>("/api/presets");
  }
  async savePreset(preset: BlueprintPreset) {
    assertSharablePreset(preset);
    return this.req<BlueprintPreset[]>("/api/presets", { method: "POST", body: JSON.stringify(preset) });
  }
  deletePreset(id: string) {
    return this.req<BlueprintPreset[]>(`/api/presets/${id}`, { method: "DELETE" });
  }
  listCourses() {
    return this.req<Course[]>("/api/courses");
  }
  saveCourse(course: Course) {
    return this.req<Course[]>("/api/courses", { method: "POST", body: JSON.stringify(course) });
  }
  listSubmissions() {
    return this.req<ProjectSubmissionRecord[]>("/api/courses/submissions");
  }
  saveSubmission(record: ProjectSubmissionRecord) {
    return this.req<ProjectSubmissionRecord[]>("/api/courses/submissions", {
      method: "POST",
      body: JSON.stringify(record),
    });
  }
  async listAvatars() {
    return mergeWithKit(await this.req<AvatarProfile[]>("/api/avatars"));
  }
  async saveAvatar(avatar: AvatarProfile) {
    const clean = assertSavableAvatar(avatar);
    return mergeWithKit(await this.req<AvatarProfile[]>("/api/avatars", { method: "POST", body: JSON.stringify(clean) }));
  }
  async deleteAvatar(id: string) {
    return mergeWithKit(await this.req<AvatarProfile[]>(`/api/avatars/${encodeURIComponent(id)}`, { method: "DELETE" }));
  }
  async listPrivateAvatars() {
    if (this.demoUser && !hasPermission(this.demoUser.role, "avatar:manage")) return [];
    return sortPrivate(await this.req<AvatarProfile[]>("/api/private-avatars"));
  }
  async savePrivateAvatars(avatars: AvatarProfile[]) {
    const clean = avatars.map(assertSavablePrivateAvatar);
    return sortPrivate(await this.req<AvatarProfile[]>("/api/private-avatars", { method: "POST", body: JSON.stringify(clean) }));
  }
  async deletePrivateAvatar(id: string) {
    return sortPrivate(await this.req<AvatarProfile[]>(`/api/private-avatars/${encodeURIComponent(id)}`, { method: "DELETE" }));
  }
  async listFonts() {
    return mergeWithBuiltIns(await this.req<FontAsset[]>("/api/fonts"));
  }
  async saveFont(font: FontAsset) {
    const clean = assertSavableFont(font);
    return mergeWithBuiltIns(await this.req<FontAsset[]>("/api/fonts", { method: "POST", body: JSON.stringify(clean) }));
  }
  async deleteFont(id: string) {
    return mergeWithBuiltIns(await this.req<FontAsset[]>(`/api/fonts/${encodeURIComponent(id)}`, { method: "DELETE" }));
  }
  async listVoiceModels() {
    return sortVoiceModels(await this.req<VoiceModelVersion[]>("/api/voice-models"));
  }
  async saveVoiceModel(voice: VoiceModelVersion) {
    const clean = assertSavableVoiceModel(voice);
    return sortVoiceModels(await this.req<VoiceModelVersion[]>("/api/voice-models", { method: "POST", body: JSON.stringify(clean) }));
  }
  async deleteVoiceModel(id: string) {
    return sortVoiceModels(await this.req<VoiceModelVersion[]>(`/api/voice-models/${encodeURIComponent(id)}`, { method: "DELETE" }));
  }
  async listMediaItems() {
    return sortItems(await this.req<MediaItem[]>("/api/media"), "recent");
  }
  async saveMediaItem(item: MediaItem) {
    const clean = assertSavableItem(item);
    return sortItems(await this.req<MediaItem[]>("/api/media", { method: "POST", body: JSON.stringify(clean) }), "recent");
  }
  async deleteMediaItem(id: string) {
    return sortItems(await this.req<MediaItem[]>(`/api/media/${encodeURIComponent(id)}`, { method: "DELETE" }), "recent");
  }
  async resetDemoData() {
    await this.req("/api/presets/reset", { method: "POST" });
  }
}

/**
 * Storage follows sign-in: Firebase sign-in uses Firestore, OIDC uses the FastAPI backend,
 * and demo mode uses this browser's localStorage (or the API when NEXT_PUBLIC_STORAGE_MODE=api).
 */
export function getDemoRepository(user: StudioUser): StudioRepository {
  if (process.env.NEXT_PUBLIC_STORAGE_MODE === "api") return new FastApiRepository(user);
  return new LocalStorageRepository(user);
}
