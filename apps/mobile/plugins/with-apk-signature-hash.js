const { withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

// The APK signature fingerprint is baked into Android resources instead of being
// shipped in JavaScript (audit #73). Patching Hermes bytecode is trivial; editing
// a compiled resource requires re-signing the APK, which changes its certificate.
const RESOURCE_FILE = "ujianku_security.xml";
const RESOURCE_NAME = "ujianku_expected_apk_signature_sha256";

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

  if (expected.length > 0 && !/^[0-9a-f]{64}$/.test(expected)) {
    throw new Error(
      "EXPO_PUBLIC_APK_SIGNATURE_SHA256 harus 64 karakter hex (SHA-256 tanpa titik dua).",
    );
  }

  const contents = `<?xml version="1.0" encoding="utf-8"?>
<!-- Generated at build time from EXPO_PUBLIC_APK_SIGNATURE_SHA256. Do not edit. -->
<resources>
  <string name="${RESOURCE_NAME}" translatable="false">${escapeXml(expected)}</string>
</resources>
`;

  return withDangerousMod(config, [
    "android",
    async (configWithMod) => {
      const valuesDirectory = path.join(
        configWithMod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "values",
      );
      fs.mkdirSync(valuesDirectory, { recursive: true });
      fs.writeFileSync(path.join(valuesDirectory, RESOURCE_FILE), contents, "utf8");
      return configWithMod;
    },
  ]);
};
