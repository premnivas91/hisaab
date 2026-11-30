const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '..');

const config = getDefaultConfig(projectRoot);

// 1. Watch monorepo packages and roots
config.watchFolders = [workspaceRoot];

// 2. Ignore non-web monorepo directories to prevent file-watcher CPU exhaustion
config.resolver.blockList = [
  /.*[\/\\]apps[\/\\]client[\/\\]android[\/\\]app[\/\\]build[\/\\].*/,
  /.*[\/\\]android[\/\\]app[\/\\]build[\/\\].*/,
  /.*[\/\\]BACKEND[\/\\].*/,
  /.*[\/\\]apps[\/\\]api[\/\\].*/,
  /.*[\/\\]backups[\/\\].*/,
  /.*[\/\\]\.expo[\/\\].*/,
  /.*[\/\\](?:FRONTEND|apps[\/\\]web)[\/\\]dist[\/\\].*/,
];

// 3. Let Metro know where to resolve packages and in what order
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// 4. Force deduplication of React, React DOM, and core singletons
const singletonPackages = [
  'react',
  'react-dom',
  'react-native-web',
  '@tanstack/react-query',
  'expo-router',
  'expo',
];

const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  // On web, react-native must alias to react-native-web
  if (platform === 'web' && moduleName === 'react-native') {
    try {
      const resolvedPath = require.resolve('react-native-web', { paths: [projectRoot, workspaceRoot] });
      return {
        filePath: resolvedPath,
        type: 'sourceFile',
      };
    } catch (e) {
      // Fallback to default resolution
    }
  }

  // Web has no Firebase native modules. Android and iOS must resolve the real packages;
  // an empty module makes every messaging import undefined and crashes after login.
  if (
    platform === 'web' &&
    (moduleName.startsWith('@react-native-firebase/') || moduleName === '@react-native-firebase')
  ) {
    return {
      type: 'empty',
    };
  }

  for (const pkg of singletonPackages) {
    if (moduleName === pkg || moduleName.startsWith(pkg + '/')) {
      try {
        const resolvedPath = require.resolve(moduleName, { paths: [projectRoot, workspaceRoot] });
        return {
          filePath: resolvedPath,
          type: 'sourceFile',
        };
      } catch (e) {
        // Fallback to default resolution
      }
    }
  }

  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

// 5. Disable hierarchical lookup so packages don't crawl outside nodeModulesPaths
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
