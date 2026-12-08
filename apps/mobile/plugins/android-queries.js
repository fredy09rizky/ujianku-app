const { withAndroidManifest } = require("@expo/config-plugins");

// Android 11+ hides other installed apps unless the app declares them in
// <queries>. The integrity collector needs to see virtual-Android containers,
// app cloners, root managers and hook frameworks, so the packages are listed
// explicitly here instead of asking for QUERY_ALL_PACKAGES (less invasive).
// Keep this list in sync with the group constants in UjiankuCoreModule.kt.
const VM_PACKAGES = [
  "com.vmos.pro",
  "com.vmos.glb",
  "com.vmos.android",
  "com.vphoneos.titan",
  "com.gaga.vphone",
  "com.smartgaga.android",
  "com.clone.android.dual.space",
];

const CLONER_PACKAGES = [
  "com.lbe.parallel.intl",
  "com.lbe.parallel",
  "com.parallel.space.pro",
  "com.parallel.space.lite",
  "io.va.exposed",
  "io.va.exposed66",
  "com.oasisfeng.island",
];

const ROOT_PACKAGES = [
  "com.topjohnwu.magisk",
  "io.github.huskydg.magisk",
  "eu.chainfire.supersu",
  "com.koushikdutta.superuser",
  "com.thirdparty.superuser",
  "com.kingroot.kinguser",
  "com.noshufou.android.su",
];

const HOOK_PACKAGES = [
  "de.robv.android.xposed.installer",
  "org.lsposed.manager",
  "org.lsposed.lspatch",
];

const QUERY_PACKAGES = [
  ...VM_PACKAGES,
  ...CLONER_PACKAGES,
  ...ROOT_PACKAGES,
  ...HOOK_PACKAGES,
];

// Android's documented opt-out for app-virtualization engines: a container app
// is required to respect this property and refuse to run the APK in a clone.
const SECURE_ENV_PROPERTY = "REQUIRE_SECURE_ENV";

function withAndroidQueries(config) {
  return withAndroidManifest(config, (configWithManifest) => {
    const manifest = configWithManifest.modResults.manifest;

    const queries = Array.isArray(manifest.queries) ? manifest.queries : [];
    const knownPackages = new Set();
    for (const query of queries) {
      if (!Array.isArray(query.package)) {
        continue;
      }
      query.package = query.package.filter((entry) => {
        const name = entry && entry.$ && entry.$["android:name"];
        if (typeof name !== "string" || name.length === 0) {
          return true;
        }
        if (knownPackages.has(name)) {
          return false;
        }
        knownPackages.add(name);
        return true;
      });
    }

    const missingPackages = QUERY_PACKAGES.filter((name) => !knownPackages.has(name));
    if (missingPackages.length > 0) {
      let packageHost = queries.find((query) => Array.isArray(query.package));
      if (!packageHost) {
        if (queries.length > 0) {
          packageHost = queries[0];
          packageHost.package = [];
        } else {
          packageHost = { package: [] };
          queries.push(packageHost);
        }
      }
      for (const name of missingPackages) {
        packageHost.package.push({ $: { "android:name": name } });
      }
    }
    manifest.queries = queries;

    const application = Array.isArray(manifest.application) ? manifest.application[0] : undefined;
    if (application) {
      const properties = Array.isArray(application.property) ? application.property : [];
      const hasSecureEnv = properties.some(
        (property) => property && property.$ && property.$["android:name"] === SECURE_ENV_PROPERTY,
      );
      if (!hasSecureEnv) {
        properties.push({
          $: { "android:name": SECURE_ENV_PROPERTY, "android:value": "1" },
        });
        application.property = properties;
      }
    }

    return configWithManifest;
  });
}

module.exports = withAndroidQueries;
