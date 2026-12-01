# Questline

Personal planner for tasks, projects, levels, ranks, and routines.

## Run locally

Use Node.js 20.19+ in the 20.x series, or 22.12+.

```sh
npm ci
npm run dev
```

Open the address shown by Vite. Use the same address and browser profile to access saved data. Data is stored in IndexedDB. Clearing site data deletes local progress.

`npm run build` checks TypeScript types and creates the static production build in `dist/`.

`npm test` verifies quantity progress, undo, completion rewards, recurrence, and backup compatibility.

## Android APK

On Windows, install JDK 17 or newer and Android SDK Platform 35 with Build Tools 35.0.0. Set `JAVA_HOME` and `ANDROID_HOME`, then run `npm ci` and `pwsh -File android/build-apk.ps1`. The script produces `android/Questline-debug.apk` for Android 8.0 or later. It signs with a local debug key kept in `.android-local/` so subsequent builds from the same checkout can update the app.

The Android app runs offline and keeps its own planner data. Use **Profile → Backup** to move data between the browser and Android app.

## Backup

In **Profile → Backup**, use **Export backup** to download a JSON file containing the planner data. **Restore backup** validates the file and replaces this browser's data after confirmation.

## Customize

- [Planner settings](src/config/planner.ts) define XP by difficulty, the project completion bonus, XP sounds, the level curve, and ranks. Changes to XP values affect future completions. Saved completions retain the XP already earned.
- [Theme](src/ui/theme.css) defines colors, typography, and visual variables. [Layout](src/ui/planner.css) uses these variables for components and responsive layouts.

## Architecture

- `domain` calculates progression, project completion, legacy challenge HP, and routine occurrences.
- `application` implements planner actions and defines the persistence contract.
- `infrastructure` implements the contract with Dexie. Writes are transactional.
- `ui` receives injected actions and renders Profile, Objectives, and Routine. `main.tsx` connects the layers.

In Objectives, **Today** shows recurring occurrences scheduled for today, one-time tasks completed today, and unfinished one-time tasks whose start date has arrived. **All tasks** lets you edit any task across projects and standalone tasks. The task form defaults the start date to today. Projects group tasks and award their completion bonus when they contain at least one task and all linked tasks are complete. Each project has an expandable task list. Deleting a project deletes its tasks and their history, removing their XP and the project bonus. Unchecking or deleting a task removes XP from that completion. Achievements displays trophies from completed projects.

Projects use the persisted `goals` and `goalId` fields to preserve existing data and backup compatibility.

In Routine, dragging modifies the selected occurrence. Use the block form to edit an entire weekly series. Task recurrence and routine copies share the day picker in [FormControls](src/ui/FormControls.tsx). It supports optional dates. Weekly repetition uses an accessible switch.

Legacy challenge data remains compatible with backups and historical XP calculations.

The interface, built-in labels, messages, and documentation use English. Full dates display as `DD/MM/YYYY`. Numbers use `en-US` formatting. Navigation uses `#profile`, `#objectives`, and `#routine`. Older navigation links remain supported through explicit compatibility aliases. User-authored content and persisted data are preserved.

## Recurring tasks

Choose **Completion mode → Quantity** for a task with a numeric target and an optional unit (for example, 10 exercises). Use **+1** or enter an amount and choose **Add**. Entries stop at the target. **Undo last entry** removes the most recent addition, including a bulk addition. Progress is saved between sessions and included in backups. Reaching the target completes the task and awards its XP once; undoing below the target removes that completion and any dependent project bonus. Changing the target preserves recorded quantities and recalculates completion. Quantity tasks have one cumulative target with no start date or recurrence. Unfinished quantity tasks are always available in Today, including older tasks saved with a future start date. Legacy recurring quantity tasks remain readable; saving them in the editor combines their recorded quantities into one counter and preserves historical completions.

In the task form, choose a start date and enable Repeat to set an interval in days, weeks, or months. Weekly rules let you select weekdays. Monthly rules follow the start date and use the last available day in shorter months. The optional end condition, by date or occurrence count, is collapsed. The preview shows the first five dates.

In Objectives, use a task's frequency map to correct earlier completions. Each occurrence awards XP once and can be unchecked. The frequency map distinguishes completed occurrences, missed occurrences, future dates, and unscheduled days. Unscheduled days are excluded from pending tasks and the expected occurrence count.

Legacy rules remain readable in stored data and backups. Editing and saving a task with an old activity and rest cycle replaces that cycle with the selected interval. Daily, weekly, and monthly rules retain their settings when edited. The form explains the conversion and preserves previous completions. Recurring tasks without an end condition keep their project in progress.
