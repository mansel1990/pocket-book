import type { ExpoConfig } from 'expo/config';

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;

if (process.env.EAS_BUILD && !apiBaseUrl) {
  throw new Error('EXPO_PUBLIC_API_BASE_URL is required');
}

const config: ExpoConfig = {
  name: 'Pocketbook',
  slug: 'pocketbook',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  scheme: 'pocketbook',
  userInterfaceStyle: 'light',
  platforms: ['android'],
  android: {
    package: 'com.sanjay.pocketbook',
    softwareKeyboardLayoutMode: 'resize',
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#23A07F',
    },
    intentFilters: [
      {
        action: 'SEND',
        category: ['DEFAULT'],
        data: [
          { mimeType: 'text/plain' },
          { mimeType: 'text/csv' },
          { mimeType: 'text/comma-separated-values' },
          { mimeType: 'application/pdf' },
        ],
      },
    ],
  },
  plugins: [
    'expo-router',
    'expo-dev-client',
    'expo-secure-store',
    'expo-sqlite',
    'expo-font',
    'expo-status-bar',
    [
      'expo-splash-screen',
      { backgroundColor: '#EEF4F1', image: './assets/splash-icon.png', imageWidth: 180 },
    ],
    [
      'expo-share-intent',
      {
        disableIOS: true,
        androidIntentFilters: ['text/*', 'text/csv', 'application/pdf'],
      },
    ],
  ],
  extra: {
    apiBaseUrl,
    eas: {
      projectId: '64ff263f-d0cd-4145-9e18-64dd6f497d74',
    },
  },
};

export default config;
