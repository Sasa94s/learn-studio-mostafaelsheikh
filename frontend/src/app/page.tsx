"use client";

import React, { useEffect, useState } from "react";
import { BlueprintPreset } from "@/types/blueprint";
import { Course, Lesson, ProjectSubmissionRecord } from "@/types/course";
import { UserRole } from "@/types/auth";
import { DEMO_USERS, hasPermission } from "@/lib/auth";
import { DEFAULT_COURSES, DEFAULT_PRESETS } from "@/lib/defaults";
import { getRepository } from "@/lib/storage";
import { bumpPatch } from "@/lib/blueprint/schema";
import { StudioNavbar } from "@/components/layout/StudioNavbar";
import { BlueprintStudio } from "@/components/blueprint/BlueprintStudio";
import { CourseWorkspace } from "@/components/course/CourseWorkspace";
import { PresetVault } from "@/components/presets/PresetVault";
import { GovernancePanel } from "@/components/governance/GovernancePanel";

export default function StudioHomePage() {
  const repo = getRepository();
  const [activeTab, setActiveTab] = useState<"blueprint" | "courses" | "presets" | "governance">("blueprint");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [role, setRole] = useState<UserRole>("owner");
  const [presets, setPresets] = useState<BlueprintPreset[]>(DEFAULT_PRESETS);
  const [activePresetId, setActivePresetId] = useState<string>(DEFAULT_PRESETS[0].id);
  const [courses, setCourses] = useState<Course[]>(DEFAULT_COURSES);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(DEFAULT_COURSES[0].lessons[0]);
  const [submissions, setSubmissions] = useState<ProjectSubmissionRecord[]>([]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    (async () => {
      const [p, c, s] = await Promise.all([
        repo.listPresets(),
        repo.listCourses(),
        repo.listSubmissions(),
      ]);
      if (p.length) {
        setPresets(p);
        setActivePresetId(p[0].id);
      }
      if (c.length) {
        setCourses(c);
        setSelectedLesson(c[0].lessons[0] || null);
      }
      setSubmissions(s);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const user = DEMO_USERS[role];
  const activePreset = presets.find((p) => p.id === activePresetId) || presets[0];

  const handleUpdateActivePreset = (next: BlueprintPreset) => {
    setPresets((prev) => prev.map((p) => (p.id === next.id ? next : p)));
  };

  const handleSavePreset = async (preset: BlueprintPreset) => {
    const next = await repo.savePreset(preset);
    setPresets(next);
  };

  const handleClonePreset = async (preset: BlueprintPreset) => {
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
  };

  const handleDeletePreset = async (id: string) => {
    const next = await repo.deletePreset(id);
    setPresets(next);
    if (activePresetId === id && next[0]) {
      setActivePresetId(next[0].id);
    }
  };

  const handleSaveCourse = async (course: Course) => {
    const next = await repo.saveCourse(course);
    setCourses(next);
  };

  const handleSaveSubmission = async (record: ProjectSubmissionRecord) => {
    const next = await repo.saveSubmission(record);
    setSubmissions(next);
  };

  const handleResetDemo = async () => {
    await repo.resetDemoData();
    setPresets(DEFAULT_PRESETS);
    setActivePresetId(DEFAULT_PRESETS[0].id);
    setCourses(DEFAULT_COURSES);
    setSelectedLesson(DEFAULT_COURSES[0].lessons[0]);
    setSubmissions([]);
  };

  return (
    <div className="min-h-screen bg-ground text-ink">
      <StudioNavbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        theme={theme}
        onToggleTheme={() => setTheme(theme === "light" ? "dark" : "light")}
        user={user}
        onSwitchRole={setRole}
        activeLens={activePreset.droneDesign.activeLens}
      />

      <main className="mx-auto max-w-7xl px-4 py-6">
        {activeTab === "blueprint" && (
          <BlueprintStudio
            preset={activePreset}
            presets={presets}
            selectedLesson={selectedLesson}
            canWrite={hasPermission(role, "blueprint:write")}
            canExport={hasPermission(role, "bundle:export")}
            onSelectPreset={setActivePresetId}
            onChangePreset={handleUpdateActivePreset}
            onSavePreset={handleSavePreset}
            onClonePreset={handleClonePreset}
          />
        )}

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
            onSwitchRole={setRole}
            onResetDemoData={handleResetDemo}
          />
        )}
      </main>
    </div>
  );
}
