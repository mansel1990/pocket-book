import { Redirect, Stack, useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect } from 'react';
import { HouseholdProvider } from '../../src/household';
import { useSession } from '../../src/session';
import { usePalette } from '../../src/theme';

export default function MainLayout() {
  const { jwt, refreshMe } = useSession();
  const colors = usePalette();
  const router = useRouter();
  const { hasShareIntent } = useShareIntent();

  useEffect(() => {
    if (jwt) void refreshMe();
  }, [jwt, refreshMe]);

  useEffect(() => {
    if (hasShareIntent) router.push('/import');
  }, [hasShareIntent, router]);

  if (!jwt) return <Redirect href="/sign-in" />;
  return (
    <HouseholdProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="import" options={{ animation: 'slide_from_bottom' }} />
        <Stack.Screen name="account" />
      </Stack>
    </HouseholdProvider>
  );
}
