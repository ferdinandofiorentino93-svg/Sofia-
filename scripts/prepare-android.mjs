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


const variablesPath = path.resolve("android/variables.gradle");
if (!fs.existsSync(variablesPath)) {
  throw new Error("variables.gradle non trovato: il progetto Android non è stato generato correttamente.");
}
let variables = fs.readFileSync(variablesPath, "utf8");
variables = variables.replace(/compileSdkVersion\\s*=\\s*\\d+/, "compileSdkVersion = 36");
variables = variables.replace(/targetSdkVersion\\s*=\\s*\\d+/, "targetSdkVersion = 36");
fs.writeFileSync(variablesPath, variables);
console.log("Android SDK impostato su API 36 per la build CI.");
\n// Native runtime permission used by Android 17 when connecting to LAN Ollama hosts.
const javaRoot = path.resolve("android/app/src/main/java/it/sofia/studio");
fs.mkdirSync(javaRoot, { recursive: true });

const pluginSource = `package it.sofia.studio;

import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "LocalNetworkPermission",
    permissions = {
        @Permission(alias = "localNetwork", strings = {"android.permission.ACCESS_LOCAL_NETWORK"})
    }
)
public class LocalNetworkPermissionPlugin extends Plugin {
    @PluginMethod
    public void request(PluginCall call) {
        if (Build.VERSION.SDK_INT < 37 || getPermissionState("localNetwork") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("localNetwork", call, "localNetworkPermissionResult");
    }

    @PermissionCallback
    private void localNetworkPermissionResult(PluginCall call) {
        if (getPermissionState("localNetwork") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", true);
            call.resolve(result);
        } else {
            call.reject("Per collegarsi a Ollama nella rete locale serve il permesso Dispositivi nelle vicinanze.");
        }
    }
}
`;
fs.writeFileSync(path.join(javaRoot, "LocalNetworkPermissionPlugin.java"), pluginSource);

const activityPath = path.join(javaRoot, "MainActivity.java");
const activitySource = `package it.sofia.studio;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalNetworkPermissionPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
fs.writeFileSync(activityPath, activitySource);
