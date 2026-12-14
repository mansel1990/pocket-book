import Constants from 'expo-constants';

export function apiBaseUrl(): string {
  const url = (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl
    ?? process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!url) throw new Error('API base URL is missing. Set EXPO_PUBLIC_API_BASE_URL.');
  return url.replace(/\/$/, '');
}
