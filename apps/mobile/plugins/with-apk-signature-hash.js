const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

// The APK signature fingerprint is baked into Android resources instead of being
// shipped in JavaScript (audit #73). Patching Hermes bytecode is trivial; editing
// a compiled resource requires re-signing the APK, which changes its certificate.
const RESOURCE_FILE = "ujianku_security.xml";
const RESOURCE_NAME = "ujianku_expected_apk_signature_sha256";
// Resource shrinking (`enableShrinkResourcesInReleaseBuilds`) deletes resources it
// believes are unused. The hash is read by name at runtime (`getIdentifier`), so
// the shrinker cannot see the reference and stripped the string from the release
// APK — every device then failed the signature check (bug found 3 Dec 2026).
// `res/raw/keep.xml` with `tools:keep` is the documented way to pin it.
const KEEP_FILE = "keep.xml";

function normalizeHex(value) {
  return value.replace(/[:\s]/g, "").toLowerCase();
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

module.exports = function withApkSignatureHash(config) {
  const raw = process.env.EXPO_PUBLIC_APK_SIGNATURE_SHA256 ?? "";
  const expected = normalizeHex(raw);
  const isEasBuild = process.env.EAS_BUILD === "true";

  if (expected.length > 0 && !/^[0-9a-f]{64}$/.test(expected)) {
    throw new Error(
      "EXPO_PUBLIC_APK_SIGNATURE_SHA256 harus 64 karakter hex (SHA-256 tanpa titik dua).",
    );
  }

  if (expected.length === 0 && isEasBuild) {
    // Without the hash the release build fails closed on every phone, so refuse
    // to ship it instead of producing an APK nobody can use.
    throw new Error(
      "EXPO_PUBLIC_APK_SIGNATURE_SHA256 wajib diisi pada EAS build (profil preview/production).",
    );
  }

  const contents = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated at build time from EXPO_PUBLIC_APK_SIGNATURE_SHA256. Do not edit. -->
<resources>
  <string name="${RESOURCE_NAME}" translatable="false">${escapeXml(expected)}</string>
</resources>
`;

  const keepContents = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated at build time. Keeps the expected signature hash alive when
     resource shrinking is enabled: it is referenced only by name at runtime. -->
<resources xmlns:tools="http://schemas.android.com/tools"
  tools:keep="@string/${RESOURCE_NAME}" />
`;

  return withDangerousMod(config, [
    "android",
    async (configWithMod) => {
      const resDirectory = path.join(
        configWithMod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
      );
      const valuesDirectory = path.join(resDirectory, "values");
      const rawDirectory = path.join(resDirectory, "raw");
      fs.mkdirSync(valuesDirectory, { recursive: true });
      fs.mkdirSync(rawDirectory, { recursive: true });
      fs.writeFileSync(path.join(valuesDirectory, RESOURCE_FILE), contents, "utf8");
      fs.writeFileSync(path.join(rawDirectory, KEEP_FILE), keepContents, "utf8");
      return configWithMod;
    },
  ]);
};
