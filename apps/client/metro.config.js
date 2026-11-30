const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Watch all files in the monorepo
config.watchFolders = [workspaceRoot];

// 2. Let Metro know where to resolve packages and in what order
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// 3. Force deduplication of React, React Native, and core singletons
const singletonPackages = [
  'react',
  'react-native',
  '@tanstack/react-query',
  'expo-router',
  'expo',
  'expo-secure-store',
  '@react-native-firebase/app',
  '@react-native-firebase/auth',
];

const defaultResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  for (const pkg of singletonPackages) {
    if (moduleName === pkg || moduleName.startsWith(pkg + '/')) {
      try {
        const resolvedPath = require.resolve(moduleName, { paths: [projectRoot] });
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

// 4. Disable hierarchical lookup so packages don't crawl outside nodeModulesPaths
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
