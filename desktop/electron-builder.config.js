"use strict";

// Two apps from one codebase: "Learn Studio" (bundled web export, works offline) and
// "Learn Studio Preview" (shows the local web preview at localhost:3100).
const preview = process.env.LEARN_STUDIO_MODE === "preview";

module.exports = {
  appId: preview ? "com.mostafaelsheikh.learnstudio.preview" : "com.mostafaelsheikh.learnstudio",
  productName: preview ? "Learn Studio Preview" : "Learn Studio",
  copyright: "Mostafa ElSheikh",
  directories: { output: preview ? "dist/preview" : "dist/app", buildResources: "build" },
  files: ["src/**/*", "package.json"],
  extraResources: [
    { from: "app-config.json", to: "app-config.json" },
    ...(preview ? [] : [{ from: "web", to: "web" }]),
  ],
  mac: {
    category: "public.app-category.education",
    target: [{ target: "zip", arch: ["universal"] }],
    // Free: ad-hoc signature only. No Apple Developer ID, no notarization (see docs/Mac-App.md).
    identity: "-",
    hardenedRuntime: false,
    gatekeeperAssess: false,
  },
  publish: null,
};
