# Projects and the File Menu

What the Stage Canvas has open is always a **project**: a stage and a timeline, with a name, that
you create, open, save and close from the **File** menu, as in Premiere Pro, Final Cut Pro,
Camtasia and Photoshop. Several projects can be open at once, each in its own [tab](#tabs). The first time the app opens it makes one called **Experimental
project** over the first course lesson. It is marked **not saved** until you save it.

## What a project holds

| Part | Notes |
| --- | --- |
| Stage | The project's **own copy** of a preset: layout, looks, lighting, voices, typography, imported items. Editing it never changes the preset in the vault; **Save Preset** in the Preset & export panel does that on purpose. |
| Timeline | The video of the project's lesson: scenes, clips, captions, annotations ([Timeline](Timeline.md)). |
| Theme | A theme picked in the toolbar. Without one, the project follows its track. |
| View | Light or dark, and which presenter the preview shows. Changing it does not count as an edit. |

A project's lesson is one of two kinds:

- **Course lesson** (the first project, or a lesson picked in **Course & Concepts**): the timeline
  *is* the course lesson's video, so timeline edits are saved to the course as you make them, with
  the review rules. **Don't save** and **Revert** affect the stage and theme, not that timeline. If
  the lesson is deleted from its course, the project goes on with its last saved copy.
- **The project's own** (**New Project**, **Save As**, **Duplicate**, or an opened file): kept only in
  the project, saved with it, and always an unreviewed draft (`مولّد بالذكاء الاصطناعي`).

## Tabs

The row above the canvas has one tab per open project. New, Open, Open Recent, an opened file and a
lesson picked in **Course & Concepts** each open a tab next to the current one; a project or lesson
that is already open just shows its tab.

| To | Do this |
| --- | --- |
| Switch | Click a tab, or `Alt+Shift+]` and `Alt+Shift+[` (`⌃Tab` and `⌃⇧Tab` in the Mac app) |
| Open another | **+** (New Project, or Open Project for roles that cannot edit) |
| See all projects | The house button shows the start screen; the tabs stay open |
| Close | The tab's **×**, the middle mouse button, or `Delete` with the tab focused |
| Reorder | Drag the tab, or right-click for **Move Left** and **Move Right** |
| Rename | Double-click the tab |
| Close several | Right-click for **Close Others**, **Close to the Right** and **Close All** |

Every open project gets its [voice by itself](Voice-Engine.md#voice-made-by-itself), which does not count as a change.

A dot on a tab means unsaved changes, and a name in italics a project that was never saved.
Switching tabs never asks to save: each project keeps its own edits, undo and redo, scene, playhead
and zoom while it is hidden. Undo starts again after a reload, or when the lesson was changed
elsewhere meanwhile. The panels and the workspace are shared by all tabs.

Only the project on the canvas can record, export a video, make captions, process audio or capture
motion. While one of these runs the studio does not switch projects, and says what to finish or
stop first, so that nothing is cut off or lands in the wrong project.

## File menu

In the top bar on every tab, and in the Mac app's menu bar with the same items.

| Item | Shortcut | What it does |
| --- | --- | --- |
| **New Project…** | `⌘N` (Mac app) | Name, size (16:9, 9:16, 1:1), theme and a template with a picture of each |
| **Open Project…** | `⌘O` | The projects on this device, with **Rename**, **Duplicate**, **Export** and **Delete**, and **Open a file…** for a `.lstudio` file |
| **Open Recent** | | The last eight saved projects |
| **Close Project** | `⌘W` (Mac app) | Closes its tab and shows the next one, or the start screen after the last |
| **Close All Projects** | | Closes every tab, asking about each one with unsaved changes; **Cancel** stops there |
| **Next Project**, **Previous Project** | `Alt+Shift+]`, `Alt+Shift+[`; `⌃Tab`, `⌃⇧Tab` in the Mac app | Another tab |
| **Save** | `⌘S` | Saves on this device; asks for a name the first time |
| **Save As…** | `⌘⇧S` | An independent copy under a new name, which takes the project's tab |
| **Rename Project…** | | |
| **Revert to Saved…** | | Back to the last save, after a confirmation |
| **Import…** | `⌘⇧I` | Files onto the stage ([Import](Templates-and-Projects.md#import)) |
| **Export Project File…** | | One `.lstudio` file to move to another device |
| **Export Video…** | | Opens the [Video export](Video-Export.md) panel |
| **Publish to Social Media…** | | Opens the **Publish** tab with this project (owner only; [Social Publishing](Social-Publishing.md)) |
| **Change Template…** | | Another template for this project's stage |
| **Save as Template…** | | This stage as a template |

Use `Ctrl` in place of `⌘` outside the Mac. The browser keeps `⌘N` and `⌘W` for itself. In the Mac
app `⌘W` closes the project and `⌘⇧W` closes the window.

The project's name is under the wordmark and in the window title, with **unsaved changes** (a dot
in the title) while there are any. Closing a project with unsaved changes asks **Save**, **Don't
save** or **Cancel**.

With no project open, or from the house button, the canvas shows the **start screen**: **New project…**, **Open a file…** and
the saved projects. A `.lstudio` file can be dropped there too. Roles that cannot edit the stage
can open, close and export projects, but not create or save them.

## Where projects are kept

On this device only, in the browser's IndexedDB `learn-studio-projects`, separately per signed-in
user (demo roles share one library). Every open tab is saved half a second after each change along
with its unsaved edits, so a reload, a crash or the Mac app's restart for an update brings them back
as they were, still marked unsaved. Nothing is uploaded. Clearing the browser's site data deletes the
library, so export a file of anything that matters.

If the browser blocks IndexedDB, the studio says so and keeps projects until it is closed.
A project that is open in a tab cannot be deleted. Deleting cannot be undone; its imported files and recordings stay in the local media
store. **Reset Local Prototype Data** in demo mode deletes the projects too.

## Project files

A `.lstudio` file is a zip:

| Path | Content |
| --- | --- |
| `project.json` | Format version 2: name, preset, lesson with its timeline, theme, view, the template it uses, and the lists of files |
| `assets/<id>` | Files imported onto the stage |
| `media/<sha256>` | Recordings and media the timeline uses, up to 1 GB in total |

A file that is missing on this device or goes over the limit is left out, and the message after
exporting says how many were. Opening a file always adds a **new** project and never replaces one.
Version 1 files (a preset with its template and files) still open.

A file may have been edited by someone else, so opening one re-applies the brand guardrails, cleans
the timeline, and brings the lesson in as an unreviewed draft: a file can never grant
`بإشراف مصطفى`. Exported files leave the review sign-off out.

## Not yet

- Putting a project's own lesson into a course.
- Opening `.lstudio` files from Finder, and saving straight back to a file.
- Undo for stage edits (the timeline has it).
- Two projects side by side, and copying clips or layers from one tab to another.
- Working in one project while another records or exports.
- Review comments inside the project file.

## Code

| File | What |
| --- | --- |
| `frontend/src/types/project.ts` | `StudioProject` |
| `frontend/src/lib/project/project.ts` | Making, copying, renaming and checking projects |
| `frontend/src/lib/project/store.ts` | The device library and the session |
| `frontend/src/lib/project/tabs.ts` | Opening, closing, moving and switching tabs |
| `frontend/src/lib/project/canvasMemory.ts` | What a hidden tab keeps in memory: undo, scene, playhead, zoom |
| `frontend/src/lib/stage/projectFile.ts` | The `.lstudio` file |
| `frontend/src/components/project/` | `useProjects`, the tabs, the File menu, the dialogs and the start screen; `busyWork.ts` holds the work that blocks a switch (a new long job on the canvas should call `useBusyWork`) |
| `frontend/src/lib/workspace/panels.ts` | `PROJECT_COMMANDS` (run by the page) and `STAGE_COMMANDS` (run by the canvas) |
| `desktop/src/projectMenu.js` | The Mac app's File menu; the page sends it the recent projects |
