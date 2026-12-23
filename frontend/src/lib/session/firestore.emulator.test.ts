/**
 * Option A end to end against the Firebase emulators (Auth + Firestore with firestore.rules).
 * Skipped unless FIREBASE_EMULATORS=1. Run from the repo root:
 *   (cd firebase && npm run emulators:test-app)
 */
import { beforeAll, describe, expect, it } from "vitest";
import { GoogleAuthProvider, signInWithCredential, signOut } from "firebase/auth";
import { doc, setDoc } from "firebase/firestore";
import { DEFAULT_COURSES } from "@/lib/defaults";
import { applyLessonGovernance } from "@/lib/governance";
import { KIT_AVATARS, cloneAvatar } from "@/lib/avatars/library";
import { createPrivateAvatar, saveChange } from "@/lib/avatars/privateAvatars";
import { BRAND_FONTS, fontFromUrl } from "@/lib/typography/fonts";
import type { StudioUser } from "@/types/auth";
import type { Course, ProjectSubmissionRecord } from "@/types/course";

const RUN = process.env.FIREBASE_EMULATORS === "1";
const OWNER = "owner@example.test";

describe.skipIf(!RUN)("Firestore repository with emulators", () => {
  let fb: typeof import("./firebaseClient");
  let Repo: typeof import("./firestoreRepository").FirestoreRepository;

  beforeAll(async () => {
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "fake";
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = "demo-learn-studio.firebaseapp.com";
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-learn-studio";
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID = "1:1:web:1";
    process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS = "1";
    process.env.NEXT_PUBLIC_OWNER_EMAIL = OWNER;
    fb = await import("./firebaseClient");
    Repo = (await import("./firestoreRepository")).FirestoreRepository;
  });

  async function signInAs(email: string, verified = true): Promise<StudioUser | null> {
    const s = fb.getFirebaseServices()!;
    await signOut(s.auth);
    const fakeIdToken = JSON.stringify({ sub: email, email, email_verified: verified, name: email.split("@")[0] });
    const cred = await signInWithCredential(s.auth, GoogleAuthProvider.credential(fakeIdToken));
    return fb.studioUserFor(cred.user, s.db);
  }

  it("runs the owner, reviewer, author and learner flows under the rules", async () => {
    const { db } = fb.getFirebaseServices()!;
    const suffix = Date.now().toString(36);
    const rev = `rev-${suffix}@example.test`;
    const author = `author-${suffix}@example.test`;
    const learner = `learner-${suffix}@example.test`;

    // Owner by config; assigns staff roles.
    const owner = await signInAs(OWNER);
    expect(owner?.role).toBe("owner");
    await setDoc(doc(db, "studio_roles", rev), { role: "reviewer" });
    await setDoc(doc(db, "studio_roles", author), { role: "author" });

    // The starter course's human-supervised lesson has no stored sign-off yet: shown as AI-generated.
    const ownerRepo = new Repo(db, owner!);
    const seeded = await ownerRepo.listCourses();
    expect(ownerRepo.demotedLessonIds.length).toBeGreaterThan(0);
    const courseId = `course-${suffix}`;
    const base: Course = { ...JSON.parse(JSON.stringify(seeded[0])), id: courseId };
    await ownerRepo.saveCourse(base);

    // The owner's private cartoon and its archived version land together, apart from the shared avatars.
    const toon = createPrivateAvatar({
      fileName: "toon.png", mimeType: "image/png", dataUrl: "data:image/png;base64,iVBORw0KGgo=",
      width: 1, height: 1, sha256: "c".repeat(64), uploadedAt: new Date().toISOString(),
    });
    await ownerRepo.savePrivateAvatars([toon]);
    const kept = await ownerRepo.savePrivateAvatars(saveChange([toon], { ...toon, name: "Renamed" }).writes);
    expect(kept.filter((x) => x.id === toon.id || x.archive?.versionOf === toon.id)).toHaveLength(2);
    expect((await ownerRepo.listAvatars()).some((x) => x.id === toon.id)).toBe(false);

    // Owner clones the kit presenter and gives the clone a portrait; the kit original stays.
    const myAvatar = {
      ...cloneAvatar(KIT_AVATARS[0]),
      id: `avatar_${suffix}`,
      portraitReferenceFile: "me.png",
      portrait: {
        fileName: "me.png", mimeType: "image/png" as const, dataUrl: "data:image/png;base64,iVBORw0KGgo=",
        width: 1, height: 1, sha256: "b".repeat(64), uploadedAt: new Date().toISOString(),
      },
    };
    const avatars = await ownerRepo.saveAvatar(myAvatar);
    expect(avatars[0]).toBe(KIT_AVATARS[0]);
    expect(avatars.find((a) => a.id === myAvatar.id)?.portrait?.fileName).toBe("me.png");
    await expect(ownerRepo.saveAvatar({ ...KIT_AVATARS[0], name: "changed" })).rejects.toThrow();

    // Reviewer approves lesson 0.
    const reviewer = await signInAs(rev);
    expect(reviewer?.role).toBe("reviewer");
    const reviewerRepo = new Repo(db, reviewer!);
    let course = (await reviewerRepo.listCourses()).find((c) => c.id === courseId)!;
    const approved = applyLessonGovernance(course.lessons[0], { ...course.lessons[0], contentSource: "human-supervised" }, reviewer!).lesson;
    await reviewerRepo.saveCourse({ ...course, lessons: [approved, ...course.lessons.slice(1)] });
    course = (await reviewerRepo.listCourses()).find((c) => c.id === courseId)!;
    expect(course.lessons[0].contentSource).toBe("human-supervised");

    // Author writes the course directly, changing reviewed content but keeping the label.
    const authorUser = await signInAs(author);
    expect(authorUser?.role).toBe("author");
    const authorRepo = new Repo(db, authorUser!);
    const tampered = { ...course, lessons: [{ ...course.lessons[0], summary: "quietly changed" }, ...course.lessons.slice(1)] };
    const afterTamper = (await authorRepo.saveCourse(tampered)).find((c) => c.id === courseId)!;
    expect(afterTamper.lessons[0].contentSource).toBe("ai-generated");
    expect(authorRepo.demotedLessonIds).toContain(course.lessons[0].id);
    // Authors see the avatar library but cannot change it.
    expect((await authorRepo.listAvatars()).some((a) => a.id === `avatar_${suffix}`)).toBe(true);
    await expect(authorRepo.saveAvatar({ ...cloneAvatar(KIT_AVATARS[0]), id: `avatar_author_${suffix}` })).rejects.toThrow();
    await expect(authorRepo.deleteAvatar(`avatar_${suffix}`)).rejects.toThrow();
    // Authors add and remove library fonts; brand fonts stay read-only.
    const linked = { ...fontFromUrl("https://fonts.googleapis.com/css2?family=Cairo", "Cairo Link", "arabic"), id: `font_${suffix}` };
    expect((await authorRepo.saveFont(linked)).some((f) => f.id === linked.id)).toBe(true);
    expect((await ownerRepo.listFonts())[0]).toBe(BRAND_FONTS[0]);
    await expect(authorRepo.saveFont({ ...BRAND_FONTS[0], locked: false })).rejects.toThrow();
    expect((await authorRepo.deleteFont(linked.id)).some((f) => f.id === linked.id)).toBe(false);
    // Authors cannot record a sign-off themselves.
    await expect(
      setDoc(doc(db, "lesson_signoffs", course.lessons[0].id), {
        lessonId: course.lessons[0].id, approvedBy: author, approvedAt: new Date().toISOString(), contentHash: "a".repeat(64),
      })
    ).rejects.toThrow();

    // Learner: reads courses, cannot write them, submits and sees only their own work.
    const learnerUser = await signInAs(learner);
    expect(learnerUser?.role).toBe("learner");
    const learnerRepo = new Repo(db, learnerUser!);
    expect((await learnerRepo.listCourses()).some((c) => c.id === courseId)).toBe(true);
    await expect(learnerRepo.saveCourse(course)).rejects.toThrow();
    expect(await learnerRepo.listPresets()).toEqual([]);
    const record: ProjectSubmissionRecord = {
      id: `sub-${suffix}`, courseId, lessonId: course.lessons[0].id, learnerEmail: "spoof@example.test",
      mode: "manual-upload", notes: "", submittedAt: new Date().toISOString(), status: "submitted",
    };
    const mine = await learnerRepo.saveSubmission(record);
    expect(mine.map((s) => s.learnerEmail)).toEqual([learner]);

    // Unverified accounts get no role.
    expect(await signInAs(`unverified-${suffix}@example.test`, false)).toBeNull();
    expect(DEFAULT_COURSES.length).toBeGreaterThan(0);
  }, 60000);
});
