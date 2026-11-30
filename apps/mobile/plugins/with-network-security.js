const { withAndroidManifest, withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

// Cleartext HTTP is only needed while developing against a local Worker. Release
// builds must not permit it at all, so the exemption list is chosen per build.
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "10.0.2.2"];

function buildNetworkSecurityXml(allowCleartextLocalhost) {
  const domainConfig = allowCleartextLocalhost
    ? `
  <domain-config cleartextTrafficPermitted="true">
${LOCAL_HOSTS.map(
  (host) => `    <domain includeSubdomains="false">${host}</domain>`,
).join("\n")}
  </domain-config>`
    : "";

  return `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="false">
    <trust-anchors>
      <certificates src="system" />
    </trust-anchors>
  </base-config>${domainConfig}
</network-security-config>
`;
}

module.exports = function withNetworkSecurity(config) {
  // `EXPO_PUBLIC_DEV_API=1` is only set for local development builds.
  const allowCleartextLocalhost = process.env.EXPO_PUBLIC_DEV_API === "1";

  config = withAndroidManifest(config, (configWithManifest) => {
    const application = configWithManifest.modResults.manifest.application?.[0];
    if (application) {
      application.$["android:networkSecurityConfig"] = "@xml/network_security_config";
      application.$["android:usesCleartextTraffic"] = "false";
      application.$["android:allowBackup"] = "false";
    }
    return configWithManifest;
  });

  config = withDangerousMod(config, [
    "android",
    async (configWithMod) => {
      const xmlDirectory = path.join(
        configWithMod.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res",
        "xml",
      );
      fs.mkdirSync(xmlDirectory, { recursive: true });
      fs.writeFileSync(
        path.join(xmlDirectory, "network_security_config.xml"),
        buildNetworkSecurityXml(allowCleartextLocalhost),
        "utf8",
      );
      return configWithMod;
    },
  ]);

  return config;
};
