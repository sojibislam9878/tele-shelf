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
