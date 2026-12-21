"use client";

import React, { useEffect, useState } from "react";
import { BlueprintPreset } from "@/types/blueprint";
import { Course, Lesson, ProjectSubmissionRecord } from "@/types/course";
import type { StudioUser } from "@/types/auth";
import type { LessonVideo } from "@/types/timeline";
import { applyLessonGovernance } from "@/lib/governance";
import { hasPermission } from "@/lib/auth";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import type { StudioRepository } from "@/lib/storage";
import { useStudioSession, type StudioSession } from "@/lib/session/useStudioSession";
import { SignInScreen } from "@/components/auth/SignInScreen";
import { RoleAssignments } from "@/components/auth/RoleAssignments";
import { bumpPatch } from "@/lib/blueprint/schema";
import { StudioNavbar } from "@/components/layout/StudioNavbar";
import { BlueprintStudio } from "@/components/blueprint/BlueprintStudio";
import { CourseWorkspace } from "@/components/course/CourseWorkspace";
import { PresetVault } from "@/components/presets/PresetVault";
import { GovernancePanel } from "@/components/governance/GovernancePanel";
import type { AvatarProfile } from "@/types/avatar";
import type { VoiceModelVersion } from "@/types/persona";
import { KIT_AVATARS } from "@/lib/avatars/library";
import type { FontAsset } from "@/types/typography";
import type { MediaItem } from "@/types/media";
import { BUILT_IN_FONTS } from "@/lib/typography/fonts";
import { useWorkspaceLayout } from "@/components/workspace/useWorkspaceLayout";
import { WindowMenu } from "@/components/workspace/WindowMenu";
import type { ReviewDecisionKind, ReviewLink } from "@/types/review";
import { REVIEW_STAFF, newReviewId, readReviewParam, reviewAccess } from "@/lib/review/comments";
import { lessonContentHash } from "@/lib/session/signoffs";
import { CanvasReviewPanel } from "@/components/review/CanvasReviewPanel";
import { ReviewGuestView } from "@/components/review/ReviewGuestView";

export default function StudioHomePage() {
  const session = useStudioSession();
  if (session.status !== "ready" || !session.user || !session.repo) return <SignInScreen session={session} />;
  // Remount on a user or role change so data reloads under the new permissions.
  return <Studio key={`${session.user.id}:${session.user.role}`} session={session} user={session.user} repo={session.repo} />;
}

function Studio({ session, user, repo }: { session: StudioSession; user: StudioUser; repo: StudioRepository }) {
  const role = user.role;
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"blueprint" | "courses" | "presets" | "governance">("blueprint");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [presets, setPresets] = useState<BlueprintPreset[]>(DEFAULT_PRESETS);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [courses, setCourses] = useState<Course[]>(DEFAULT_COURSES);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(DEFAULT_COURSES[0].lessons[0]);
  const [submissions, setSubmissions] = useState<ProjectSubmissionRecord[]>([]);
  const [avatars, setAvatars] = useState<AvatarProfile[]>(KIT_AVATARS);
  const [fonts, setFonts] = useState<FontAsset[]>(BUILT_IN_FONTS);
  const [voiceModels, setVoiceModels] = useState<VoiceModelVersion[]>([]);
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const workspace = useWorkspaceLayout({
    canManageVoices: hasPermission(role, "voice:manage"),
    canReview: reviewAccess(user).canRead,
    active: activeTab === "blueprint",
  });
  // A review link (?review=<token>) opens one lesson's review.
  const [reviewLink, setReviewLink] = useState<ReviewLink | null>(null);
  const [reviewLinkShown, setReviewLinkShown] = useState(false);
  const onCanvas = activeTab === "blueprint";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    (async () => {
      const [p, c, s, a, f, v, m] = await Promise.all([
        repo.listPresets(),
        repo.listCourses(),
        repo.listSubmissions(),
        repo.listAvatars(),
        repo.listFonts(),
        hasPermission(role, "voice:manage") ? repo.listVoiceModels() : Promise.resolve([] as VoiceModelVersion[]),
        hasPermission(role, "blueprint:read") ? repo.listMediaItems() : Promise.resolve([] as MediaItem[]),
      ]);
      setMediaItems(m);
      setAvatars(a);
      setFonts(f);
      setVoiceModels(v);
      if (p.length) {
        setPresets(p);
        setActivePresetId(p[0].id);
      }
      if (c.length) {
        setCourses(c);
        setSelectedLesson(c[0].lessons[0] || null);
      }
      setSubmissions(s);
      const demoted = (repo as { demotedLessonIds?: string[] }).demotedLessonIds ?? [];
      if (demoted.length) {
        setNotice(
          `${demoted.length} lesson(s) are shown as مولّد بالذكاء الاصطناعي because their review sign-off is missing or older than the content. An owner or reviewer can approve them again.`
        );
      }
    })().catch((e: unknown) => setNotice(`Could not load studio data: ${e instanceof Error ? e.message : String(e)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const token = readReviewParam(window.location.search);
    if (!token) return;
    if (!repo.reviews?.supportsLinks) {
      setNotice("Review links need the online studio. Offline, send a review file from the Review panel instead.");
      return;
    }
    repo.reviews
      .openLink(token)
      .then((link) => (link ? setReviewLink(link) : setNotice("This review link was not found.")))
      .catch((e: unknown) => setNotice(`Could not open the review link: ${e instanceof Error ? e.message : String(e)}`));
  }, [repo]);

  // Review staff land on the canvas with the lesson selected and the Review panel open.
  const linkedLesson = reviewLink ? courses.flatMap((c) => c.lessons).find((l) => l.id === reviewLink.lessonId) ?? null : null;
  useEffect(() => {
    if (!reviewLink || !linkedLesson || reviewLinkShown || !REVIEW_STAFF.includes(role)) return;
    setReviewLinkShown(true);
    setSelectedLesson(linkedLesson);
    setActiveTab("blueprint");
    workspace.show("review");
  }, [reviewLink, linkedLesson, reviewLinkShown, role, workspace]);

  const activePreset = presets.find((p) => p.id === activePresetId) || presets[0];

  /** Storage can refuse a write (rules, network); show why instead of failing silently. */
  const guarded =
    <A extends unknown[]>(fn: (...args: A) => Promise<void>) =>
    async (...args: A) => {
      try {
        await fn(...args);
      } catch (e) {
        setNotice(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
      }
    };

  const handleUpdateActivePreset = (next: BlueprintPreset) => {
    setPresets((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  };

  const handleSavePreset = guarded(async (preset: BlueprintPreset) => {
    const next = await repo.savePreset(preset);
    setPresets(next);
  });

  const handleClonePreset = guarded(async (preset: BlueprintPreset) => {
    const cloned: BlueprintPreset = {
      ...JSON.parse(JSON.stringify(preset)),
      id: `preset_${Date.now()}`,
      // Same slug, next patch version, so the diff viewer pairs it with its parent.
      version: bumpPatch(preset.version),
      updatedAt: new Date().toISOString(),
    };
    const next = await repo.savePreset(cloned);
    setPresets(next);
    setActivePresetId(cloned.id);
  });

  const handleDeletePreset = guarded(async (id: string) => {
    const next = await repo.deletePreset(id);
    setPresets(next);
    if (activePresetId === id && next[0]) {
      setActivePresetId(next[0].id);
    }
  });

  /** Throws on refusal so the avatar editor can keep the owner's unsaved edits. */
  const handleSaveAvatar = async (avatar: AvatarProfile) => {
    setAvatars(await repo.saveAvatar(avatar));
  };

  const handleDeleteAvatar = guarded(async (id: string) => {
    setAvatars(await repo.deleteAvatar(id));
  });

  /** Throws on refusal so the voice library can keep the owner's unsaved edits. */
  const handleSaveVoiceModel = async (voice: VoiceModelVersion) => {
    setVoiceModels(await repo.saveVoiceModel(voice));
  };

  const handleDeleteVoiceModel = guarded(async (id: string) => {
    setVoiceModels(await repo.deleteVoiceModel(id));
  });

  /** Throws on refusal so the typography panel can show why. */
  const handleSaveFont = async (font: FontAsset) => {
    setFonts(await repo.saveFont(font));
  };

  const handleDeleteFont = guarded(async (id: string) => {
    setFonts(await repo.deleteFont(id));
  });

  /** Throws on refusal so the media bin can show why. */
  const handleSaveMediaItem = async (item: MediaItem) => {
    setMediaItems(await repo.saveMediaItem(item));
  };

  const handleDeleteMediaItem = async (id: string) => {
    setMediaItems(await repo.deleteMediaItem(id));
  };

  const handleSaveCourse = guarded(async (course: Course) => {
    const next = await repo.saveCourse(course);
    setCourses(next);
  });

  /** Timeline edits from the canvas save the lesson through review governance, like course edits. */
  const handleChangeLessonVideo = guarded(async (lessonId: string, video: LessonVideo) => {
    const course = courses.find((c) => c.lessons.some((l) => l.id === lessonId));
    const prev = course?.lessons.find((l) => l.id === lessonId);
    if (!course || !prev) return;
    const { lesson, notice: governanceNotice } = applyLessonGovernance(prev, { ...prev, video }, user);
    setSelectedLesson(lesson);
    setCourses(await repo.saveCourse({ ...course, lessons: course.lessons.map((l) => (l.id === lessonId ? lesson : l)) }));
    if (governanceNotice) setNotice(governanceNotice);
  });

  /** Records a verdict in the review log. Throws so the Review panel can show why. */
  const recordDecision = async (lesson: Lesson, decision: ReviewDecisionKind, note: string) => {
    if (!repo.reviews) throw new Error("Review storage is not available here.");
    await repo.reviews.addDecision({
      id: newReviewId("dec"),
      lessonId: lesson.id,
      decision,
      by: user.email,
      at: new Date().toISOString(),
      contentHash: await lessonContentHash(lesson),
      note,
    });
  };

  /** Approve from the Review panel: the same governance and sign-off path as the course editor. */
  const handleApproveLesson = async (_lesson: Lesson, note: string) => {
    const course = courses.find((c) => c.lessons.some((l) => l.id === _lesson.id));
    const prev = course?.lessons.find((l) => l.id === _lesson.id);
    if (!course || !prev) throw new Error("The lesson was not found.");
    const { lesson, notice: governanceNotice } = applyLessonGovernance(prev, { ...prev, contentSource: "human-supervised" }, user);
    if (lesson.contentSource !== "human-supervised") throw new Error(governanceNotice ?? "Only an owner or reviewer can approve بإشراف مصطفى.");
    setCourses(await repo.saveCourse({ ...course, lessons: course.lessons.map((l) => (l.id === lesson.id ? lesson : l)) }));
    setSelectedLesson(lesson);
    await recordDecision(lesson, "approved", note);
  };

  const handleRequestChanges = async (_lesson: Lesson, note: string) => {
    const prev = courses.flatMap((c) => c.lessons).find((l) => l.id === _lesson.id);
    if (!prev) throw new Error("The lesson was not found.");
    await recordDecision(prev, "changes_requested", note);
  };

  const handleSaveSubmission = guarded(async (record: ProjectSubmissionRecord) => {
    const next = await repo.saveSubmission(record);
    setSubmissions(next);
  });

  const handleResetDemo = guarded(async () => {
    await repo.resetDemoData();
    setPresets(DEFAULT_PRESETS);
    setActivePresetId(DEFAULT_PRESETS[0].id);
    setCourses(DEFAULT_COURSES);
    setSelectedLesson(DEFAULT_COURSES[0].lessons[0]);
    setSubmissions([]);
    setAvatars(KIT_AVATARS);
    setFonts(BUILT_IN_FONTS);
    setVoiceModels([]);
    setMediaItems([]);
  });

  const noticeBar = notice && (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-lg border border-edge bg-surface px-4 py-2 text-xs text-ink-body ${
        onCanvas ? "absolute left-1/2 top-16 z-50 w-[min(42rem,calc(100%-2rem))] -translate-x-1/2 shadow-brand" : "mb-4"
      }`}
    >
      <span>{notice}</span>
      <button type="button" onClick={() => setNotice(null)} className="text-ink-muted hover:text-ink">
        Dismiss
      </button>
    </div>
  );

  // Someone without a studio review role who opened a review link sees only that review.
  if (reviewLink && repo.reviews && !REVIEW_STAFF.includes(role) && role !== "ai_pipeline") {
    return <ReviewGuestView user={user} link={reviewLink} lesson={linkedLesson} store={repo.reviews} onSignOut={() => void session.signOut()} />;
  }

  return (
    <div className={onCanvas ? "flex h-screen flex-col overflow-hidden bg-ground text-ink" : "min-h-screen bg-ground text-ink"}>
      <StudioNavbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme(theme === "light" ? "dark" : "light")}
        user={user}
        onSwitchRole={session.switchRole}
        onSignOut={() => void session.signOut()}
        activeLens={activePreset.droneDesign.activeLens}
        windowMenu={onCanvas ? <WindowMenu workspace={workspace} /> : undefined}
      />

      {onCanvas && (
        <main className="relative min-h-0 flex-1">
          {noticeBar}
          <BlueprintStudio
            workspace={workspace}
            preset={activePreset}
            presets={presets}
            selectedLesson={selectedLesson}
            user={user}
            canWrite={hasPermission(role, "blueprint:write")}
            canExport={hasPermission(role, "bundle:export")}
            onSelectPreset={setActivePresetId}
            onChangePreset={handleUpdateActivePreset}
            onSavePreset={handleSavePreset}
            onClonePreset={handleClonePreset}
            avatars={avatars}
            canManageAvatars={hasPermission(role, "avatar:manage")}
            onSaveAvatar={handleSaveAvatar}
            onDeleteAvatar={handleDeleteAvatar}
            voiceModels={voiceModels}
            canManageVoices={hasPermission(role, "voice:manage")}
            onSaveVoiceModel={handleSaveVoiceModel}
            onDeleteVoiceModel={handleDeleteVoiceModel}
            fonts={fonts}
            trackThemeId={courses.find((c) => c.lessons.some((l) => l.id === selectedLesson?.id))?.themeId}
            canManageFonts={hasPermission(role, "preset:manage")}
            onSaveFont={handleSaveFont}
            onDeleteFont={handleDeleteFont}
            mediaItems={mediaItems}
            role={role}
            canManageMedia={hasPermission(role, "media:manage")}
            onSaveMediaItem={handleSaveMediaItem}
            onDeleteMediaItem={handleDeleteMediaItem}
            onChangeLessonVideo={(id, video) => void handleChangeLessonVideo(id, video)}
            canImportPresets={hasPermission(role, "preset:manage")}
            onImportPreset={handleSavePreset}
            reviewPanel={
              <CanvasReviewPanel
                user={user}
                store={repo.reviews}
                onApprove={hasPermission(role, "governance:approve_human") ? handleApproveLesson : undefined}
                onRequestChanges={hasPermission(role, "governance:approve_human") ? handleRequestChanges : undefined}
              />
            }
          />
        </main>
      )}

      {!onCanvas && (
      <main className="mx-auto max-w-7xl px-4 py-6">
        {noticeBar}
        {activeTab === "courses" && (
          <CourseWorkspace
            courses={courses}
            presets={presets}
            submissions={submissions}
            user={user}
            canWrite={hasPermission(role, "course:write")}
            canApproveHuman={hasPermission(role, "governance:approve_human")}
            canExport={hasPermission(role, "bundle:export")}
            onSaveCourse={handleSaveCourse}
            onSaveSubmission={handleSaveSubmission}
            onSelectLessonForStudio={setSelectedLesson}
          />
        )}

        {activeTab === "presets" && (
          <PresetVault
            presets={presets}
            activePresetId={activePreset.id}
            selectedLesson={selectedLesson}
            canManage={hasPermission(role, "preset:manage")}
            canExport={hasPermission(role, "bundle:export")}
            onSelect={(id) => {
              setActivePresetId(id);
              setActiveTab("blueprint");
            }}
            onImportPreset={handleSavePreset}
            onClonePreset={handleClonePreset}
            onDeletePreset={handleDeletePreset}
          />
        )}

        {activeTab === "governance" && (
          <GovernancePanel
            user={user}
            onSwitchRole={session.switchRole}
            onResetDemoData={session.mode === "demo" ? handleResetDemo : null}
            roleAdmin={session.mode === "firebase" && hasPermission(role, "admin:manage_roles") ? <RoleAssignments /> : undefined}
          />
        )}
      </main>
      )}
    </div>
  );
}
