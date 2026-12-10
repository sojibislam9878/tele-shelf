# Tele-Shelf Android shell

A test APK: a Capacitor app that opens https://tele-shelf.vercel.app full screen, with
its own icon and an offline screen. The real native app (React Native) comes later.

The APK is built by `.github/workflows/android-apk.yml` on every push that touches this
folder, or by hand (Actions → Android APK → Run workflow). Download it from the
**android-latest** release.

`assets/` holds the generated icon and splash images.
