import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  basePath: '/react-native-ruler-date-picker',
  experimental: {
    serverActions: {
      // Allow Server Actions when proxied behind md-rehman.dev Multi-Zone rewrites
      allowedOrigins: [
        'md-rehman.dev',
        '*.md-rehman.dev',
        'react-native-ruler-date-picker-docs.vercel.app',
        'localhost:3000',
        'localhost:4000',
      ],
    },
  },
  async redirects() {
    return [
      {
        source: '/',
        destination: '/react-native-ruler-date-picker',
        basePath: false,
        permanent: false,
      },
    ];
  },
  eslint: { ignoreDuringBuilds: true },
  transpilePackages: [
    'react-native-reanimated',
    'react-native-gesture-handler',
    'react-native-ruler-date-picker'
  ],
  webpack: (config, { webpack }) => {
    config.resolve.alias = {
      ...(config.resolve.alias || {}),
      'react-native$': 'react-native-web',
      'expo-haptics$': false,
      // Deduplicate Reanimated and Gesture Handler across apps/docs and workspace packages
      'react-native-reanimated': path.resolve(__dirname, 'node_modules/react-native-reanimated'),
      'react-native-gesture-handler': path.resolve(__dirname, 'node_modules/react-native-gesture-handler'),
    }
    config.resolve.extensions = [
      '.web.js',
      '.web.jsx',
      '.web.ts',
      '.web.tsx',
      ...config.resolve.extensions,
    ]
    config.plugins.push(
      new webpack.DefinePlugin({
        __DEV__: process.env.NODE_ENV !== 'production',
      })
    )
    return config
  },
};

export default nextConfig;
