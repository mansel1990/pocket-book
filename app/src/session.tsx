import * as SecureStore from 'expo-secure-store';
import * as SplashScreen from 'expo-splash-screen';
import * as SQLite from 'expo-sqlite';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { authenticate, type AuthInput, type Me } from './api';
import { getPref, migrate, setPref } from './db';
import { useTheme, type Mode } from './theme';

const JWT_KEY = 'pocketbook.jwt';

type SessionValue = {
  jwt: string | null;
  me: Me | null;
  db: SQLite.SQLiteDatabase;
  signIn: (input: AuthInput) => Promise<void>;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<void>;
  setMe: (me: Me) => void;
};

const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const { setMode } = useTheme();
  const [db, setDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [jwt, setJwt] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const database = await SQLite.openDatabaseAsync('pocketbook.db');
        await migrate(database);
        const stored = await SecureStore.getItemAsync(JWT_KEY);
        const theme = await getPref(database, 'theme');
        if (theme === 'light' || theme === 'dark') setMode(theme);
        if (cancelled) return;
        setJwt(stored);
        setDb(database);
      } catch (caught) {
        if (cancelled) return;
        SplashScreen.hideAsync().catch(() => {});
        setError(caught instanceof Error ? caught.message : 'The app could not start');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [setMode]);

  const signIn = useCallback(async (input: AuthInput) => {
    if (!db) throw new Error('The phone storage is not open yet');
    const result = await authenticate(input);
    await SecureStore.setItemAsync(JWT_KEY, result.jwt);
    await setPref(db, 'me', JSON.stringify(result.me));
    setMe(result.me);
    setJwt(result.jwt);
  }, [db]);

  const signOut = useCallback(async () => {
    await SecureStore.deleteItemAsync(JWT_KEY);
    if (db) await db.runAsync('delete from cache');
    setMe(null);
    setJwt(null);
  }, [db]);

  const refreshMe = useCallback(async () => {
    if (!jwt || !db) return;
    const { getMe } = await import('./api');
    try {
      const profile = await getMe(jwt);
      await setPref(db, 'me', JSON.stringify(profile));
      setMe(profile);
    } catch {
      const saved = await getPref(db, 'me');
      if (saved) setMe(JSON.parse(saved) as Me);
    }
  }, [db, jwt]);

  const value = useMemo<SessionValue | null>(
    () => (db ? { jwt, me, db, signIn, signOut, refreshMe, setMe } : null),
    [db, jwt, me, signIn, signOut, refreshMe],
  );

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: '#EEF4F1' }}>
        <Text style={{ color: '#0F2326', textAlign: 'center' }}>{error}</Text>
      </View>
    );
  }
  if (!value) return null;
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export async function saveTheme(db: SQLite.SQLiteDatabase, mode: Mode): Promise<void> {
  await setPref(db, 'theme', mode);
}
