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

`npm test` verifies task completion, undo, XP rewards, recurrence, and backup compatibility.

## Android APK

On Windows, install JDK 17 or newer and Android SDK Platform 35 with Build Tools 35.0.0. Set `JAVA_HOME` and `ANDROID_HOME`, then run `npm ci` and `pwsh -File android/build-apk.ps1`. The script produces `android/Questline-debug.apk` for Android 8.0 or later. It signs with a local debug key kept in `.android-local/` so subsequent builds from the same checkout can update the app.

The Android app runs offline and keeps its own planner data. Use **Settings → Backup** to move data between the browser and Android app.

## Backup

In **Settings → Backup**, use **Export backup** to download a JSON file containing the planner data. **Restore backup** validates the file and replaces this browser's data after confirmation.

Saved quantity tasks, including those in older backups, now use a single completion checkbox per task or recurring occurrence. Recorded completions and their XP are preserved. Partial counts are discarded.

## Customize

- [Planner settings](src/config/planner.ts) define XP by difficulty, the project completion bonus, XP sounds, the level curve, and ranks. Changes to XP values affect future completions. Saved completions retain the XP already earned.
- [Theme](src/ui/theme.css) defines colors, typography, and visual variables. [Layout](src/ui/planner.css) uses these variables for components and responsive layouts.

## Architecture

- `domain` calculates progression, project completion, legacy challenge HP, and routine occurrences.
- `application` implements planner actions and defines the persistence contract.
- `infrastructure` implements the contract with Dexie. Writes are transactional.
- `ui` receives injected actions and renders Home, Profile, Goals, Routine, Habits, and Settings. `main.tsx` connects the layers.

**Home** opens by default. It shows today’s routine in time order and the same task list as **Goals → Today**. Tasks can be checked off directly from Home.

In Goals and Home, **Today’s tasks** shows today’s recurring occurrences, one-time tasks dated today, and tasks completed today. **Pending tasks** separately shows unfinished one-time tasks with an earlier start date or no date. Future tasks remain in **All tasks**. **All tasks** lets you edit any task across projects and standalone tasks. The task form defaults the start date to today. Turn off **Set a start date** to leave a task undated. Projects group tasks and award their completion bonus when they contain at least one task and all linked tasks are complete. Each project has an expandable task list. Deleting a project deletes its tasks and their history, removing their XP and the project bonus. Unchecking or deleting a task removes XP from that completion. Achievements displays trophies from completed projects.

Projects use the persisted `goals` and `goalId` fields to preserve existing data and backup compatibility.

In Routine, create, drag, and resize blocks in 30-minute steps. Dragging modifies the selected occurrence. Choose weekly repetition only when creating a block. Editing or deleting a block affects that occurrence. Use Clear row, or select an hour label, to remove every block overlapping that hour from a chosen date onward across all days, including future repeats. The confirmation shows the hour and start date. New or edited blocks replace overlapping activities on the affected dates. A new weekly repetition replaces future overlaps from its start date. Task recurrence and routine copies share the day picker in [FormControls](src/ui/FormControls.tsx). It supports optional dates. Weekly repetition uses an accessible switch.

Legacy challenge data remains compatible with backups and historical XP calculations.

The interface, built-in labels, messages, and documentation use English. Full dates display as `DD/MM/YYYY`. Numbers use `en-US` formatting. Navigation uses `#home`, `#profile`, `#goals`, `#routine`, `#habits`, and `#settings`. Older navigation links remain supported through explicit compatibility aliases. User-authored content and persisted data are preserved.

## Recurring tasks

In the task form, a valid start date unlocks **Repeat**. Enable it to set an interval in days, weeks, or months. Weekly rules let you select weekdays. Monthly rules follow the start date and use the last available day in shorter months. The optional end condition, by date or occurrence count, is collapsed. The preview shows the first five dates. Turning off the start date also ends repetition when you save. Recorded completions remain available under **Occurrence history**.

In Goals, use a task's frequency map to correct earlier completions. Each occurrence awards XP once and can be unchecked. The frequency map distinguishes completed occurrences, missed occurrences, future dates, and unscheduled days. Unscheduled days are excluded from pending tasks and the expected occurrence count.

Legacy rules remain readable in stored data and backups. Editing and saving a task with an old activity and rest cycle replaces that cycle with the selected interval. Daily, weekly, and monthly rules retain their settings when edited. The form explains the conversion and preserves previous completions. Recurring tasks without an end condition keep their project in progress.

## Habits

Create a habit to maintain, such as reading daily or staying smoke-free, and choose when tracking started. Each finished day without a recorded setback adds to the accumulated total and earns 2 XP automatically. A setback day earns no daily XP. Register a setback for today or an earlier tracked date. Each habit has at most one setback per day, with a 5 XP deduction stored with that entry. Overall XP has a minimum of zero. Undo corrects an accidental entry and removes its deduction. Deleting a habit removes its history, earned XP, and deductions. Habits and setbacks are included in Settings backups, and older backups remain supported.
