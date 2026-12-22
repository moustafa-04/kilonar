# Building KiloNar

React Native with Expo (SDK 58), TypeScript, SQLite. Android only.

## Run it

You need [Node](https://nodejs.org) 24 and what React Native asks for on Android: a JDK 17 and the Android SDK ([guide](https://docs.expo.dev/get-started/set-up-your-environment/?platform=android&device=physical&mode=development-build&buildEnv=local)). Expo Go isn't enough, because the app has native code of its own.

```bash
npm install
npx expo run:android   # builds, installs and starts on a connected phone or an emulator
```

After that, `npx expo start` is enough until something native changes.

No Android tools? `npm test` runs all the logic on Node alone, and the **Android** workflow on GitHub builds an APK for you.

## Check it

```bash
npm run typecheck
npm run lint
npm test
```

Tests run against a real SQLite database in memory. They read the Arabic texts; a few read the English ones.

### See it full

An empty app shows little. This makes a backup of an invented person who has used the app for a hundred days:

```bash
npm run demo -- en 100    # demo-en.json; "ar" for Arabic
```

Copy the file to the phone, then: Settings, Backup, Restore from a file. It replaces everything in the app. The same data checks the maths: the person burns 8% less than the formulas say, and the test fails if the app doesn't find out.

### Walk through it

`.maestro/` has walks for [Maestro](https://maestro.mobile.dev): a first run, restoring a backup, every section, a Hevy import, refusing every permission, an ordinary day; the first three in English and in Arabic. The **Android** workflow runs them on the oldest and the newest Android and keeps the screenshots. Give it the id of an earlier run and it takes that run's APK with the JavaScript as it is now, which saves the long build when nothing native has changed.

## How it's put together

| Folder | What's there |
|---|---|
| `src/app` | The addresses of the screens, one line each |
| `src/core` | What every part needs: database, language, tabs and sections, reminders, reports, backup, the UI kit |
| `src/modules/health` | Weight, food, calories, measurements, sleep, phases, the first-run setup |
| `src/modules/gym` | Workouts: the log, the Hevy import, strength, volume, the next weight |
| `src/modules/patterns` | The search for patterns in all of it |

A module never imports another one, and the core never imports a module. A module says what it offers in one object, [`AppModule`](../src/core/modules/types.ts): its cards and the section each belongs to, what can be logged, its reminders, tables, metrics and settings.

- **Maths** is in `logic/`: plain functions with no database and no screen, each with tests.
- **Texts** are in `strings/ar.ts` and `strings/en.ts`. English has the type of Arabic, so a missing text doesn't compile. A third language starts there and in `src/core/i18n/language.ts`.
- **Database changes** are migrations in each module. Never edit one that has been released: add the next.
- **Right to left:** use `start` and `end`, not `left` and `right`.

The part that matters most is the learned burn: [`logic/tdee.ts`](../src/modules/health/logic/tdee.ts) and [`dynamic-tdee.ts`](../src/modules/health/dynamic-tdee.ts), and the weekly target built on it in [`checkin.ts`](../src/modules/health/checkin.ts).

## Google Drive backup

Google only lets an app in if it knows the app's package name and signing key. Without this setup, connecting an account says that it isn't available in this build, and everything else works.

1. In the [Google Cloud console](https://console.cloud.google.com), make a project and turn on the **Google Drive API**.
2. **Google Auth Platform**: audience *External*, a home page and a privacy page under Branding, the scope `drive.appdata` under Data access. Then publish the app, under Audience. That scope isn't a sensitive one, so Google doesn't review it.
3. **Clients**, create one of type *Android*, with the package name from `app.json` and the SHA-1 of the key that signs the APK. The debug build has another key, so it needs a client of its own.

Nothing goes in the code.

## Updates

A change in JavaScript, texts or images reaches phones by itself, through [EAS Update](https://docs.expo.dev/eas-update/introduction/):

```bash
npx eas-cli update --channel production --environment production --message "What changed"
```

A change with native code in it (a new native package, a permission, anything under `plugins` in `app.json`, a new Expo SDK) needs a new APK. Updates only reach the version they were made for, so raise the version first.

## Release a version

1. In `app.json`, raise `version` and `versionCode`. In `CHANGELOG.md`, write what's new under that version.
2. `git tag v1.1.0 && git push origin v1.1.0`

The **Release** workflow builds the APK, walks through it on emulators, signs it and publishes it. The app looks at the latest release once a day and tells people about it.

The signing key is made once, with `scripts/create-signing-key.ps1` on Windows, or anywhere with `keytool` and two repository secrets: `ANDROID_KEYSTORE` (the file in base64) and `ANDROID_KEYSTORE_PASSWORD`. **Keep a copy of it.** Android refuses an update signed with another key, and people would have to delete the app, and their data with it.

## Your own version

Change these in `app.json`, so that it installs beside KiloNar and doesn't take its updates: `name` and `locales`, `slug`, `owner`, `scheme`, `android.package`, `updates.url` and `extra.eas.projectId` (`npx eas-cli init` writes the last one). The addresses in `src/core/app-info.ts` too.
