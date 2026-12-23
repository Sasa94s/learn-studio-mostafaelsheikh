"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
import { StudioNavbar, type StudioTab } from "@/components/layout/StudioNavbar";
import { PublishWorkspace } from "@/components/social/PublishWorkspace";
import { BlueprintStudio } from "@/components/blueprint/BlueprintStudio";
import { CourseWorkspace } from "@/components/course/CourseWorkspace";
import { PresetVault } from "@/components/presets/PresetVault";
import { GovernancePanel } from "@/components/governance/GovernancePanel";
import type { AvatarProfile } from "@/types/avatar";
import type { VoiceModelVersion } from "@/types/persona";
import { KIT_AVATARS } from "@/lib/avatars/library";
import {
  PRIVATE_AVATAR_BLOCK,
  isPrivateAvatarId,
  removeChange,
  restoreChange,
  saveChange,
  splitPrivate,
  usesPrivateAvatar,
  versionOf,
  type PrivateChange,
} from "@/lib/avatars/privateAvatars";
import { deleteClipsOf, deviceClipStore } from "@/lib/avatars/referenceClips";
import { copyRig, deleteRig } from "@/lib/avatars/rigStore";
import { getMediaStore } from "@/lib/media/localStore";
import type { FontAsset } from "@/types/typography";
import type { MediaItem } from "@/types/media";
import { BUILT_IN_FONTS } from "@/lib/typography/fonts";
import { FILE_COMMAND_EVENT, sendFileCommand, useWorkspaceLayout } from "@/components/workspace/useWorkspaceLayout";
import { useProjects } from "@/components/project/useProjects";
import { FileMenu } from "@/components/project/FileMenu";
import { ProjectTabs } from "@/components/project/ProjectTabs";
import { ProjectDialogs, StartScreen } from "@/components/project/ProjectDialogs";
import { RECENT_LIMIT, courseLesson, projectLesson, uniqueProjectName } from "@/lib/project/project";
import type { FileCommandDetail } from "@/lib/workspace/panels";
import { isTypingTarget } from "@/lib/workspace/viewport";
import { getDesktopBridge } from "@/lib/desktop";
import { AutoVoiceMaker } from "@/components/voice/AutoVoice";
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
  const [activeTab, setActiveTab] = useState<StudioTab>("blueprint");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [presets, setPresets] = useState<BlueprintPreset[]>(DEFAULT_PRESETS);
  const [courses, setCourses] = useState<Course[]>(DEFAULT_COURSES);
  const [loaded, setLoaded] = useState(false);
  /** The lesson picked in Course & Concepts; it opens when the canvas is shown again. */
  const [pickedLesson, setPickedLesson] = useState<Lesson | null>(null);
  const [submissions, setSubmissions] = useState<ProjectSubmissionRecord[]>([]);
  const [sharedAvatars, setAvatars] = useState<AvatarProfile[]>(KIT_AVATARS);
  /** The owner's private avatars and their archive; always empty for anyone else. */
  const [privateAvatars, setPrivateAvatars] = useState<AvatarProfile[]>([]);
  const avatars = useMemo(() => [...sharedAvatars, ...splitPrivate(privateAvatars).current], [sharedAvatars, privateAvatars]);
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
  const canWrite = hasPermission(role, "blueprint:write");
  const canPublish = hasPermission(role, "social:publish");
  const canManageVoices = hasPermission(role, "voice:manage");
  /** Kept on the page once opened, so a video being rendered for a post goes on while other tabs are used. */
  const [publishOpened, setPublishOpened] = useState(false);
  /** The project File > Publish to Social Media… was chosen for; the media picker opens on it. */
  const [publishProjectId, setPublishProjectId] = useState<string | null>(null);

  const projects = useProjects({
    scope: session.mode === "demo" ? "demo" : user.id,
    ready: loaded,
    courses,
    presets,
    canWrite,
    canManageVoices,
    onNotice: setNotice,
    onShow: () => setActiveTab("blueprint"),
  });
  const project = projects.project;
  /** Every open tab's lesson, the shown one first: their voice is made in this order. */
  const openLessons = [...projects.tabs]
    .sort((a, b) => Number(b.project === project) - Number(a.project === project))
    .map(({ project: p }) => ({ lesson: projectLesson(p, courses), preset: p.preset }));
  /** Bound to the project this render shows, so a slow save or import cannot edit another tab's project. */
  const editProject = (patch: Parameters<typeof projects.edit>[1]) => project && projects.edit(project.id, patch);
  const selectedLesson = projects.lesson;
  /** Lessons shown with a private avatar in a project here: they cannot be packaged or shared. */
  const privateLessonIds = new Set(
    [...projects.library, ...projects.tabs.map((t) => t.project)].filter((p) => usesPrivateAvatar(p.preset)).map((p) => p.lesson.id)
  );
  const trackThemeOf = (lessonId: string | undefined) => courses.find((c) => c.lessons.some((l) => l.id === lessonId))?.themeId;
  // The project has its own copy of its preset, so the canvas list shows that copy.
  const canvasPresets = !project
    ? presets
    : presets.some((p) => p.id === project.preset.id)
      ? presets.map((p) => (p.id === project.preset.id ? project.preset : p))
      : [project.preset, ...presets];

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    (async () => {
      const [p, c, s, a, own, f, v, m] = await Promise.all([
        repo.listPresets(),
        repo.listCourses(),
        repo.listSubmissions(),
        repo.listAvatars(),
        // Read apart, so a problem here does not keep the studio from loading.
        repo.listPrivateAvatars().catch((e: unknown) => {
          setNotice(`Your private avatars could not be read: ${e instanceof Error ? e.message : String(e)}`);
          return [] as AvatarProfile[];
        }),
        repo.listFonts(),
        hasPermission(role, "voice:manage") ? repo.listVoiceModels() : Promise.resolve([] as VoiceModelVersion[]),
        hasPermission(role, "blueprint:read") ? repo.listMediaItems() : Promise.resolve([] as MediaItem[]),
      ]);
      setMediaItems(m);
      setAvatars(a);
      setPrivateAvatars(own);
      setFonts(f);
      setVoiceModels(v);
      if (p.length) setPresets(p);
      if (c.length) setCourses(c);
      setSubmissions(s);
      const demoted = (repo as { demotedLessonIds?: string[] }).demotedLessonIds ?? [];
      if (demoted.length) {
        setNotice(
          `${demoted.length} lesson(s) are shown as مولّد بالذكاء الاصطناعي because their review sign-off is missing or older than the content. An owner or reviewer can approve them again.`
        );
      }
    })()
      .catch((e: unknown) => setNotice(`Could not load studio data: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => setLoaded(true));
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
    if (!reviewLink || !linkedLesson || reviewLinkShown || projects.status === "loading" || !REVIEW_STAFF.includes(role)) return;
    setReviewLinkShown(true);
    projects.openLesson(linkedLesson);
    setActiveTab("blueprint");
    workspace.show("review");
  }, [reviewLink, linkedLesson, reviewLinkShown, role, workspace, projects]);

  // ---- File menu commands (the menu, the Mac app's menu bar and the shortcuts) ----
  const runProjectCommand = useRef<(d: FileCommandDetail) => void>(() => {});
  runProjectCommand.current = ({ command, id }) => {
    if (projects.status === "loading" || projects.dialog) return;
    const open = projects.project;
    if (command === "open-project") projects.setDialog({ kind: "open" });
    else if (command === "open-recent" && id) {
      projects.openById(id);
    } else if (command === "next-project") projects.step(1);
    else if (command === "previous-project") projects.step(-1);
    else if (command === "close-all-projects") projects.close(projects.tabs.map((t) => t.project.id));
    else if (command === "new-project" && canWrite) projects.setDialog({ kind: "new" });
    else if (!open) return;
    else if (command === "close-project") projects.close([open.id]);
    else if (command === "export-project") void projects.exportFile();
    else if (command === "publish-social" && canPublish) {
      setPublishProjectId(open.id);
      handleTab("publish");
    }
    else if (!canWrite) return;
    else if (command === "save-project") projects.save();
    else if (command === "save-project-as") projects.setDialog({ kind: "name", mode: "save-as", suggested: uniqueProjectName(open.name, [...projects.tabs.map((t) => t.project.name), ...projects.library.map((p) => p.name)]) });
    else if (command === "rename-project") projects.setDialog({ kind: "name", mode: "rename", suggested: open.name });
    else if (command === "revert-project" && projects.canRevert) projects.setDialog({ kind: "revert" });
  };
  useEffect(() => {
    const onCommand = (e: Event) => runProjectCommand.current((e as CustomEvent<FileCommandDetail>).detail);
    window.addEventListener(FILE_COMMAND_EVENT, onCommand);
    return () => window.removeEventListener(FILE_COMMAND_EVENT, onCommand);
  }, []);
  useEffect(() => {
    // In the Mac app the native File menu owns these keys.
    if (getDesktopBridge()?.onPanelCommand) return;
    const onKey = (e: KeyboardEvent) => {
      // Browsers keep Ctrl+Tab and Cmd+Shift+[ for their own tabs.
      if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && (e.code === "BracketRight" || e.code === "BracketLeft") && !isTypingTarget(e.target as HTMLElement)) {
        e.preventDefault();
        sendFileCommand(e.code === "BracketRight" ? "next-project" : "previous-project");
        return;
      }
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const command = k === "s" ? (e.shiftKey ? "save-project-as" : "save-project") : k === "o" && !e.shiftKey ? "open-project" : null;
      if (!command) return;
      e.preventDefault();
      sendFileCommand(command);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const recentKey = JSON.stringify(projects.library.slice(0, RECENT_LIMIT).map(({ id, name }) => ({ id, name })));
  const projectOpen = projects.status === "open";
  const tabCount = projects.tabs.length;
  useEffect(() => {
    getDesktopBridge()
      ?.setProjectMenu?.({ recent: JSON.parse(recentKey), open: projectOpen, tabs: tabCount, canWrite, canRevert: projects.canRevert })
      .catch(() => undefined); // The page's own File menu still works.
  }, [recentKey, projectOpen, tabCount, canWrite, projects.canRevert]);

  const projectTitle = project ? `${projects.dirty ? "• " : ""}${project.name}` : null;
  useEffect(() => {
    document.title = projectTitle ? `${projectTitle} | Learn Studio` : "Mostafa ElSheikh | Learn Studio";
  }, [projectTitle]);

  /** Opening the canvas after picking another lesson shows that lesson. */
  const handleTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    if (tab === "publish") setPublishOpened(true);
    if (tab !== "blueprint" || !pickedLesson) return;
    projects.openLesson(pickedLesson);
    setPickedLesson(null);
  };

  // Presets edited in each project and switched away from, so switching back keeps the edits.
  const editedPresets = useRef(new Map<string, BlueprintPreset>());
  const editedKey = (presetId: string) => `${projects.canvasKey}|${presetId}`;
  const putPresetInProject = (id: string) => {
    const next = editedPresets.current.get(editedKey(id)) ?? presets.find((p) => p.id === id);
    if (!project || !next || id === project.preset.id) return;
    editedPresets.current.set(editedKey(project.preset.id), project.preset);
    editProject({ preset: next });
  };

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


  const handleSavePreset = guarded(async (preset: BlueprintPreset) => {
    const next = await repo.savePreset(preset);
    setPresets(next);
  });

  /** Saves the project's preset to the vault; storage may correct fields, so the project takes them. */
  const handleSaveProjectPreset = guarded(async (preset: BlueprintPreset) => {
    const next = await repo.savePreset(preset);
    setPresets(next);
    const saved = next.find((p) => p.id === preset.id);
    if (saved) editProject({ preset: saved });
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
    if (project && canWrite) editProject({ preset: next.find((p) => p.id === cloned.id) ?? cloned });
  });

  const handleDeletePreset = guarded(async (id: string) => {
    const next = await repo.deletePreset(id);
    // A project that uses the preset keeps its own copy.
    setPresets(next);
  });

  /** Throws on refusal so the avatar editor can keep the owner's unsaved edits. */
  const handleSaveAvatar = async (avatar: AvatarProfile) => {
    if (isPrivateAvatarId(avatar.id)) return changePrivate((all) => saveChange(all, avatar));
    setAvatars(await repo.saveAvatar(avatar));
  };

  /** Writes a change to the private library, then moves the 3D models along with it. Throws on refusal. */
  const changePrivate = async (plan: (all: AvatarProfile[]) => PrivateChange) => {
    const { writes, models } = plan(await repo.listPrivateAvatars());
    if (!writes.length) return;
    const next = await repo.savePrivateAvatars(writes);
    for (const m of models) copyRig(m.from, m.to);
    setPrivateAvatars(next);
  };

  const handleRestorePrivateAvatar = (id: string) => changePrivate((all) => restoreChange(all, id));

  const handleDeletePrivateAvatar = async (id: string) => {
    if (!isPrivateAvatarId(id)) return;
    const next = await repo.deletePrivateAvatar(id);
    setPrivateAvatars(next);
    await deleteRig(getMediaStore(), id);
    await deleteClipsOf(deviceClipStore(), id);
  };

  /** Before a private avatar's 3D model is replaced: the avatar as it is now goes to the archive. */
  const handleKeepAvatarVersion = async (avatar: AvatarProfile) => {
    if (!isPrivateAvatarId(avatar.id)) return;
    await changePrivate((all) => {
      const now = all.find((a) => a.id === avatar.id && !a.archive);
      if (!now) return { writes: [], models: [] };
      const old = versionOf(now);
      return { writes: [old], models: [{ from: now.id, to: old.id }] };
    });
  };

  const handleDeleteAvatar = guarded(async (id: string) => {
    if (isPrivateAvatarId(id)) return changePrivate((all) => removeChange(all, id));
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
    if (project && project.lesson.id === lessonId && !(project.linked && courseLesson(courses, lessonId))) {
      // The project's own lesson: kept in the project and saved with it.
      const { lesson, notice: governanceNotice } = applyLessonGovernance(project.lesson, { ...project.lesson, video }, user);
      editProject({ lesson });
      if (governanceNotice) setNotice(governanceNotice);
      return;
    }
    const course = courses.find((c) => c.lessons.some((l) => l.id === lessonId));
    const prev = course?.lessons.find((l) => l.id === lessonId);
    if (!course || !prev) return;
    const { lesson, notice: governanceNotice } = applyLessonGovernance(prev, { ...prev, video }, user);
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
    setCourses(DEFAULT_COURSES);
    setPickedLesson(null);
    await projects.reset();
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
        onTabChange={handleTab}
        canPublish={canPublish}
        theme={theme}
        onToggleTheme={() => setTheme(theme === "light" ? "dark" : "light")}
        user={user}
        onSwitchRole={session.switchRole}
        onSignOut={() => void session.signOut()}
        activeLens={(project?.preset ?? presets[0]).droneDesign.activeLens}
        fileMenu={projects.status === "loading" ? undefined : <FileMenu projects={projects} canWrite={canWrite} canPublish={canPublish} onCanvas={onCanvas} />}
        project={project && { name: project.name, dirty: projects.dirty, temporary: project.temporary }}
        windowMenu={onCanvas && project ? <WindowMenu workspace={workspace} /> : undefined}
      />

      {canWrite && projects.status !== "loading" && <AutoVoiceMaker open={openLessons} canManageVoices={canManageVoices} />}
      {onCanvas && projects.tabs.length > 0 && <ProjectTabs projects={projects} canWrite={canWrite} />}

      {onCanvas && (
        <main className="relative min-h-0 flex-1">
          {noticeBar}
          {!project ? (
            projects.status === "closed" && (
              <StartScreen projects={projects} avatars={avatars} canWrite={canWrite} themeOf={(p) => p.themeId ?? (p.linked ? trackThemeOf(p.lesson.id) : undefined)} />
            )
          ) : (
          <BlueprintStudio
            key={projects.canvasKey}
            memory={projects.memory}
            workspace={workspace}
            preset={project.preset}
            presets={canvasPresets}
            selectedLesson={selectedLesson}
            user={user}
            canWrite={canWrite}
            canExport={hasPermission(role, "bundle:export")}
            onSelectPreset={putPresetInProject}
            onChangePreset={(preset) => editProject({ preset })}
            onSavePreset={handleSaveProjectPreset}
            onClonePreset={handleClonePreset}
            avatars={avatars}
            canManageAvatars={hasPermission(role, "avatar:manage")}
            onSaveAvatar={handleSaveAvatar}
            onDeleteAvatar={handleDeleteAvatar}
            privateAvatars={hasPermission(role, "avatar:manage") ? privateAvatars : undefined}
            onRestorePrivateAvatar={handleRestorePrivateAvatar}
            onDeletePrivateAvatar={handleDeletePrivateAvatar}
            onKeepAvatarVersion={handleKeepAvatarVersion}
            voiceModels={voiceModels}
            canManageVoices={hasPermission(role, "voice:manage")}
            onSaveVoiceModel={handleSaveVoiceModel}
            onDeleteVoiceModel={handleDeleteVoiceModel}
            fonts={fonts}
            trackThemeId={project.linked ? trackThemeOf(selectedLesson?.id) : undefined}
            projectThemeId={project.themeId}
            onChangeTheme={(themeId) => editProject({ themeId })}
            initialView={project.view}
            onViewChange={(view) => projects.setView(project.id, view)}
            onOpenProjectFile={projects.openFile}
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
            onImportPreset={handleSaveProjectPreset}
            reviewPanel={
              <CanvasReviewPanel
                user={user}
                store={repo.reviews}
                shareBlocked={selectedLesson && privateLessonIds.has(selectedLesson.id) ? PRIVATE_AVATAR_BLOCK : undefined}
                onApprove={hasPermission(role, "governance:approve_human") ? handleApproveLesson : undefined}
                onRequestChanges={hasPermission(role, "governance:approve_human") ? handleRequestChanges : undefined}
              />
            }
          />
          )}
        </main>
      )}

      {(!onCanvas || publishOpened) && (
      <main hidden={onCanvas} className="mx-auto max-w-7xl px-4 py-6">
        {!onCanvas && noticeBar}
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
            onSelectLessonForStudio={setPickedLesson}
            privateLessonIds={privateLessonIds}
          />
        )}

        {activeTab === "presets" && (
          <PresetVault
            presets={presets}
            activePresetId={project?.preset.id ?? ""}
            selectedLesson={pickedLesson ?? selectedLesson}
            canManage={hasPermission(role, "preset:manage")}
            canExport={hasPermission(role, "bundle:export")}
            onSelect={(id) => {
              putPresetInProject(id);
              handleTab("blueprint");
            }}
            onImportPreset={handleSavePreset}
            onClonePreset={handleClonePreset}
            onDeletePreset={handleDeletePreset}
          />
        )}

        {publishOpened && canPublish && (
          <div hidden={activeTab !== "publish"}>
            <PublishWorkspace
              projects={projects}
              courses={courses}
              avatars={avatars}
              themeIdOf={(p) => p.themeId ?? (p.linked ? trackThemeOf(p.lesson.id) : undefined)}
              draftKey={session.mode === "demo" ? "demo" : user.id}
              openProjectId={publishProjectId}
              onOpenedProject={() => setPublishProjectId(null)}
              onNotice={setNotice}
            />
          </div>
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
      <ProjectDialogs
        projects={projects}
        avatars={avatars}
        canWrite={canWrite}
        themeOf={(p) => p.themeId ?? (p.linked ? trackThemeOf(p.lesson.id) : undefined)}
        base={project?.preset ?? presets[0]}
        defaultThemeId={project?.themeId}
      />
    </div>
  );
}
