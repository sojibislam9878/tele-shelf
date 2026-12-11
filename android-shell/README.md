# Tele-Shelf Android shell

A test APK: a Capacitor app that opens https://tele-shelf.vercel.app full screen, with
its own icon and an offline screen. The real native app (React Native) comes later.

The APK is built by `.github/workflows/android-apk.yml` on every push that touches this
folder, or by hand (Actions → Android APK → Run workflow). Download it from the
**android-latest** release.

`assets/` holds the generated icon and splash images.

## Our own Android code

`android/` is generated on every build, so our Java lives in `native/` and
`scripts/patch-android.mjs` copies it in after `cap add android` (the workflow runs it):

- `MediaBackupPlugin.java`: lists the phone's photo/video folders and files (read-only), for
  phone backup on the website's Backup page. The page reads each file through Capacitor's
  `/_capacitor_content_/` URL and uploads it with the normal upload queue.
- `MainActivity.java`: registers the plugin.
- The script also adds the photo/video read permissions to `AndroidManifest.xml`.
