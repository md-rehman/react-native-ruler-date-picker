const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const entryPoint = path.join(projectRoot, 'index.ts');
const config = getDefaultConfig(projectRoot);

// Anchor shared native/React singletons and Babel runtime helpers to kitchensink's
// own node_modules so nested pnpm dependencies never pull duplicate instances.
const SINGLETON_PACKAGES = new Set([
  '@babel/runtime',
  'react',
  'react-dom',
  'react-native',
  'react-native-reanimated',
  'react-native-gesture-handler',
  'react-native-svg',
]);

function getPackageName(moduleName) {
  if (moduleName.startsWith('.')) return null;
  if (moduleName.startsWith('@')) {
    const parts = moduleName.split('/');
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null;
  }
  return moduleName.split('/')[0];
}

const upstreamResolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const pkgName = getPackageName(moduleName);
  const needsSingletonRoot = pkgName !== null && SINGLETON_PACKAGES.has(pkgName);
  // Bridge Metro 0.81's fileSystemLookup for hoisted metro-resolver 0.80.x so pnpm symlinks follow realpaths.
  const needsLookupBridge = Boolean(context.fileSystemLookup && !context.unstable_fileSystemLookup);

  const nextContext =
    needsSingletonRoot || needsLookupBridge
      ? {
          ...context,
          ...(needsLookupBridge ? { unstable_fileSystemLookup: context.fileSystemLookup } : null),
          ...(needsSingletonRoot ? { originModulePath: entryPoint } : null),
        }
      : context;

  const resolve = upstreamResolveRequest ?? context.resolveRequest;
  return resolve(nextContext, moduleName, platform);
};

module.exports = config;
