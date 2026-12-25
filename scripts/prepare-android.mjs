import fs from "node:fs";
import path from "node:path";

const manifestPath = path.resolve("android/app/src/main/AndroidManifest.xml");
if (!fs.existsSync(manifestPath)) {
  throw new Error("AndroidManifest.xml non trovato: esegui prima npx cap add android.");
}

let xml = fs.readFileSync(manifestPath, "utf8");
const permissions = [
  "android.permission.INTERNET",
  "android.permission.ACCESS_NETWORK_STATE",
  // Declared now for Android 17 (API 37); older Android releases ignore it.
  "android.permission.ACCESS_LOCAL_NETWORK"
];

for (const permission of permissions) {
  const declaration = `    <uses-permission android:name="${permission}" />`;
  if (!xml.includes(`android:name="${permission}"`)) {
    xml = xml.replace("<application", declaration + "\n    <application");
  }
}

xml = xml.replace(
  /<application([^>]*)>/,
  (_match, attributes) => {
    const cleaned = attributes.replace(/\sandroid:usesCleartextTraffic="[^"]*"/, "");
    return `<application${cleaned} android:usesCleartextTraffic="true">`;
  }
);

fs.writeFileSync(manifestPath, xml);
console.log("Android manifest configurato per rete e server Ollama nella LAN.");
