// Adds our own Android code to the project `cap add android` generates (android/ isn't committed).
// Run after `cap add android`, before building. Fails loudly if the generated layout changes.
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dirname, "..");
const javaDir = join(root, "android/app/src/main/java/app/teleshelf/android");
const manifest = join(root, "android/app/src/main/AndroidManifest.xml");

if (!existsSync(join(javaDir, "MainActivity.java"))) {
  throw new Error(`Generated MainActivity.java not found in ${javaDir}. Did the appId change?`);
}
for (const file of readdirSync(join(root, "native")).filter((f) => f.endsWith(".java"))) {
  copyFileSync(join(root, "native", file), join(javaDir, file));
  console.log(`copied ${file}`);
}

// Photo and video access for phone backup. Android 13+ asks per media type; older versions use storage.
const permissions = [
  '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
  '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
  '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
];
let xml = readFileSync(manifest, "utf8");
const missing = permissions.filter((p) => !xml.includes(p.split('"')[1]));
if (missing.length) {
  xml = xml.replace("</manifest>", `    ${missing.join("\n    ")}\n</manifest>`);
  writeFileSync(manifest, xml);
}
console.log(`manifest: added ${missing.length} permission(s)`);

// Sign every build with our fixed key (TS_KEYSTORE), so a new APK installs as an update
// over the old one. Without it Gradle signs with a random debug key per build machine.
const gradle = join(root, "android/app/build.gradle");
if (!existsSync(gradle)) throw new Error("android/app/build.gradle not found (Kotlin DSL?). Update the signing patch.");
const MARK = "// tele-shelf: fixed signing key";
let groovy = readFileSync(gradle, "utf8");
if (!groovy.includes(MARK)) {
  groovy += `
${MARK} (added by scripts/patch-android.mjs)
if (System.getenv("TS_KEYSTORE")) {
    android {
        signingConfigs {
            teleshelf {
                storeFile file(System.getenv("TS_KEYSTORE"))
                storePassword System.getenv("TS_KEYSTORE_PASSWORD")
                keyAlias "teleshelf"
                keyPassword System.getenv("TS_KEYSTORE_PASSWORD")
                storeType "pkcs12"
            }
        }
        buildTypes {
            debug { signingConfig signingConfigs.teleshelf }
        }
    }
}
`;
  writeFileSync(gradle, groovy);
}
console.log("gradle: fixed signing key wired in");
