const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

// shared/ (categories, money, theme) lives beside this Expo project.
config.watchFolders = [path.resolve(projectRoot, '../shared')];

// Server code needs "./money.js" style imports inside shared/ (Node ESM on Vercel).
// Metro resolves those to the .ts source here.
const sharedDir = path.resolve(projectRoot, '../shared') + path.sep;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName.startsWith('.') && moduleName.endsWith('.js') && context.originModulePath.startsWith(sharedDir)) {
    try {
      return context.resolveRequest(context, moduleName.slice(0, -3), platform);
    } catch {
      // fall through to the normal lookup
    }
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
