import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import type { BlueprintPreset } from "@/types/blueprint";
import type { Course, ProjectSubmissionRecord } from "@/types/course";
import type { StudioUser } from "@/types/auth";
import { hasPermission } from "@/lib/auth";
import { normalizePreset } from "@/lib/blueprint/schema";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import {
  assertSavableAvatar,
  assertSavableFont,
  assertSavablePrivateAvatar,
  assertSavableVoiceModel,
  assertSharablePreset,
  sortPrivate,
  sortVoiceModels,
  type StudioRepository,
} from "@/lib/storage";
import type { VoiceModelVersion } from "@/types/persona";
import type { FontAsset } from "@/types/typography";
import { mergeWithBuiltIns } from "@/lib/typography/fonts";
import type { AvatarProfile } from "@/types/avatar";
import { mergeWithKit } from "@/lib/avatars/library";
import { applySignoffs, signoffsToWrite, type SignoffRecord } from "./signoffs";
import type { MediaItem } from "@/types/media";
import { applyMediaGovernance, assertSavableItem, sortItems } from "@/lib/media/bin";
import type { ReviewStore } from "@/lib/review/store";
import { FirestoreReviewStore } from "./firestoreReviewStore";

/**
 * Option A storage. Collections: presets, avatars, private_avatars, fonts, voice_models, media_items, courses, lesson_signoffs, submissions, studio_roles,
 * and the review data (lesson_reviews, review_links) through FirestoreReviewStore.
 * firestore.rules enforces the same RBAC as the UI; this class only avoids requests the
 * rules would refuse.
 */
export class FirestoreRepository implements StudioRepository {
  private signoffs: Record<string, SignoffRecord> = {};
  reviews: ReviewStore;

  constructor(
    private db: Firestore,
    private user: StudioUser
  ) {
    this.reviews = new FirestoreReviewStore(db, user);
  }

  /** Lessons whose sign-off was missing or stale on the last load. */
  demotedLessonIds: string[] = [];

  async listPresets(): Promise<BlueprintPreset[]> {
    if (!hasPermission(this.user.role, "blueprint:read")) return [];
    const snap = await getDocs(collection(this.db, "presets"));
    const presets = snap.docs.map((d) => normalizePreset(d.data() as BlueprintPreset, DEFAULT_PRESETS[0]));
    return presets.length ? sortByUpdated(presets) : DEFAULT_PRESETS;
  }

  async savePreset(input: BlueprintPreset): Promise<BlueprintPreset[]> {
    const preset = { ...assertSharablePreset(normalizePreset(input, DEFAULT_PRESETS[0])), updatedAt: new Date().toISOString() };
    await setDoc(doc(this.db, "presets", preset.id), preset);
    return this.listPresets();
  }

  async deletePreset(id: string): Promise<BlueprintPreset[]> {
    await deleteDoc(doc(this.db, "presets", id));
    return this.listPresets();
  }

  async listMediaItems(): Promise<MediaItem[]> {
    if (!hasPermission(this.user.role, "blueprint:read")) return [];
    const snap = await getDocs(collection(this.db, "media_items"));
    return sortItems(snap.docs.map((d) => d.data() as MediaItem), "recent");
  }

  async saveMediaItem(input: MediaItem): Promise<MediaItem[]> {
    const item = assertSavableItem(applyMediaGovernance(input, this.user.role));
    await setDoc(doc(this.db, "media_items", item.id), JSON.parse(JSON.stringify(item)));
    return this.listMediaItems();
  }

  async deleteMediaItem(id: string): Promise<MediaItem[]> {
    await deleteDoc(doc(this.db, "media_items", id));
    return this.listMediaItems();
  }

  async listAvatars(): Promise<AvatarProfile[]> {
    if (!hasPermission(this.user.role, "blueprint:read")) return mergeWithKit([]);
    const snap = await getDocs(collection(this.db, "avatars"));
    return mergeWithKit(snap.docs.map((d) => d.data() as AvatarProfile));
  }

  async saveAvatar(input: AvatarProfile): Promise<AvatarProfile[]> {
    const avatar = assertSavableAvatar(input);
    // Firestore refuses undefined values; leave optional fields out instead.
    await setDoc(doc(this.db, "avatars", avatar.id), JSON.parse(JSON.stringify(avatar)));
    return this.listAvatars();
  }

  async deleteAvatar(id: string): Promise<AvatarProfile[]> {
    await deleteDoc(doc(this.db, "avatars", id));
    return this.listAvatars();
  }

  /** A collection of their own, which the rules let nobody but the owner read. */
  async listPrivateAvatars(): Promise<AvatarProfile[]> {
    if (!hasPermission(this.user.role, "avatar:manage")) return [];
    const snap = await getDocs(collection(this.db, "private_avatars"));
    return sortPrivate(snap.docs.map((d) => d.data() as AvatarProfile));
  }

  async savePrivateAvatars(input: AvatarProfile[]): Promise<AvatarProfile[]> {
    const batch = writeBatch(this.db);
    for (const a of input.map(assertSavablePrivateAvatar)) batch.set(doc(this.db, "private_avatars", a.id), a);
    await batch.commit();
    return this.listPrivateAvatars();
  }

  async deletePrivateAvatar(id: string): Promise<AvatarProfile[]> {
    await deleteDoc(doc(this.db, "private_avatars", id));
    return this.listPrivateAvatars();
  }

  async listFonts(): Promise<FontAsset[]> {
    if (!hasPermission(this.user.role, "blueprint:read")) return mergeWithBuiltIns([]);
    const snap = await getDocs(collection(this.db, "fonts"));
    return mergeWithBuiltIns(snap.docs.map((d) => d.data() as FontAsset));
  }

  async saveFont(input: FontAsset): Promise<FontAsset[]> {
    const font = assertSavableFont(input);
    await setDoc(doc(this.db, "fonts", font.id), font);
    return this.listFonts();
  }

  async deleteFont(id: string): Promise<FontAsset[]> {
    await deleteDoc(doc(this.db, "fonts", id));
    return this.listFonts();
  }

  async listVoiceModels(): Promise<VoiceModelVersion[]> {
    if (!hasPermission(this.user.role, "voice:manage")) return [];
    const snap = await getDocs(collection(this.db, "voice_models"));
    return sortVoiceModels(snap.docs.map((d) => d.data() as VoiceModelVersion));
  }

  async saveVoiceModel(input: VoiceModelVersion): Promise<VoiceModelVersion[]> {
    const voice = assertSavableVoiceModel(input);
    await setDoc(doc(this.db, "voice_models", voice.id), voice);
    return this.listVoiceModels();
  }

  async deleteVoiceModel(id: string): Promise<VoiceModelVersion[]> {
    await deleteDoc(doc(this.db, "voice_models", id));
    return this.listVoiceModels();
  }

  private async loadSignoffs(): Promise<void> {
    const snap = await getDocs(collection(this.db, "lesson_signoffs"));
    this.signoffs = Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as SignoffRecord]));
  }

  async listCourses(): Promise<Course[]> {
    const [snap] = await Promise.all([getDocs(collection(this.db, "courses")), this.loadSignoffs()]);
    const stored = snap.docs.map((d) => d.data() as Course);
    // An empty project shows the starter course; saving it stores it.
    const verified = await applySignoffs(stored.length ? sortByUpdated(stored) : DEFAULT_COURSES, this.signoffs);
    this.demotedLessonIds = verified.demotedLessonIds;
    return verified.courses;
  }

  async saveCourse(input: Course): Promise<Course[]> {
    const course = { ...input, updatedAt: new Date().toISOString() };
    const records = await signoffsToWrite(course, this.user, this.signoffs);
    const batch = writeBatch(this.db);
    batch.set(doc(this.db, "courses", course.id), course);
    for (const r of records) batch.set(doc(this.db, "lesson_signoffs", r.lessonId), r);
    await batch.commit();
    return this.listCourses();
  }

  async listSubmissions(): Promise<ProjectSubmissionRecord[]> {
    const col = collection(this.db, "submissions");
    // Learners can read only their own submissions; the rules refuse anything wider.
    const q = this.user.role === "learner" ? query(col, where("learnerEmail", "==", this.user.email)) : col;
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ProjectSubmissionRecord)
      .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  }

  async saveSubmission(record: ProjectSubmissionRecord): Promise<ProjectSubmissionRecord[]> {
    await setDoc(doc(this.db, "submissions", record.id), { ...record, learnerEmail: this.user.email });
    return this.listSubmissions();
  }

  async resetDemoData(): Promise<void> {
    throw new Error("Resetting demo data is only available in demo mode.");
  }
}

function sortByUpdated<T extends { updatedAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
