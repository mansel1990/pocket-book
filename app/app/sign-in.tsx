import { Redirect } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { useSession } from '../src/session';
import { fonts, usePalette } from '../src/theme';
import { Body, Field, H1, Logo, MainButton, Muted, Screen } from '../src/ui';

export default function SignIn() {
  const { jwt, signIn } = useSession();
  const colors = usePalette();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankEdited, setBankEdited] = useState(false);
  const [invite, setInvite] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (jwt) return <Redirect href="/" />;

  const signup = mode === 'signup';
  const ready = username.trim().length >= 3 && password.length >= 6 && (!signup || (name.trim().length > 0 && bankName.trim().length > 0));

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await signIn({
        mode,
        username: username.trim().toLowerCase(),
        password,
        name: signup ? name.trim() : undefined,
        bank_name: signup ? bankName.trim() : undefined,
        invite_code: signup && invite.trim() ? invite.trim() : undefined,
        family_name: signup && !invite.trim() ? familyName.trim() || undefined : undefined,
      });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Sign-in failed. Check your connection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen action={<MainButton label="Continue" busy={busy} disabled={!ready} onPress={() => void submit()} />}>
      <View style={{ gap: 12, paddingTop: 12 }}>
        <Logo />
        <H1>Pocketbook</H1>
        <Body>The whole home's spending, in one pocket.</Body>
      </View>
      <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="username" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" />
      {signup ? (
        <>
          <Field label="Your name" value={name} onChangeText={(value) => { setName(value); if (!bankEdited) setBankName(value); }} autoComplete="name" />
          <Field label="Name as it appears in your bank" value={bankName} onChangeText={(value) => { setBankEdited(true); setBankName(value); }} autoComplete="name" />
          <Muted>Two words or more works best, so a single name does not match other people.</Muted>
          <Field label="Invite code · only when joining" value={invite} onChangeText={setInvite} autoCapitalize="characters" autoCorrect={false} />
          {!invite.trim() ? (
            <View style={{ gap: 6 }}>
              <Field label="Family name" value={familyName} onChangeText={setFamilyName} placeholder={name.trim() ? `${name.trim()}'s family` : "Your family's name"} />
              <Muted>Blank invite code starts a family. The name defaults to yours.</Muted>
            </View>
          ) : null}
        </>
      ) : null}
      {error ? <Text style={{ color: colors.coral, fontFamily: fonts.body }}>{error}</Text> : null}
      <Text onPress={() => { setMode(signup ? 'signin' : 'signup'); setError(null); }} style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 15 }}>
        {signup ? 'Already have an account? Sign in' : 'New here? Create an account'}
      </Text>
    </Screen>
  );
}
