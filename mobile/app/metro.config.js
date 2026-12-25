const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const config = getDefaultConfig(__dirname);
config.watchFolders = [
  path.resolve(__dirname, "../../src/modules/participation"),
  path.resolve(__dirname, "../../src/shared"),
];
module.exports = config;
