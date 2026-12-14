import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { shortDate } from '../../../shared/money';
import { patchMe } from '../../src/api';
import { useSession, saveTheme } from '../../src/session';
import { fonts, memberColor, usePalette, useTheme } from '../../src/theme';
import { Card, Logo, Muted, QuietButton, Screen } from '../../src/ui';

function Chips({
  label,
  values,
  placeholder,
  onChange,
}: {
  label: string;
  values: string[];
  placeholder: string;
  onChange: (next: string[]) => void;
}) {
  const colors = usePalette();
  const [draft, setDraft] = useState('');
  const add = () => {
    const next = draft.trim();
    if (!next || values.some((value) => value.toLowerCase() === next.toLowerCase())) {
      setDraft('');
      return;
    }
    onChange([...values, next]);
    setDraft('');
  };
  return (
    <View style={{ gap: 8 }}>
      <Muted>{label}</Muted>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {values.map((value) => (
          <Pressable key={value} onPress={() => onChange(values.filter((item) => item !== value))} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.raised }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{value} ×</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          style={{ flex: 1, backgroundColor: colors.raised, borderRadius: 16, paddingHorizontal: 16, height: 44, color: colors.ink, fontFamily: fonts.body }}
        />
        <Pressable onPress={add} style={{ paddingHorizontal: 14, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.raised }}>
          <Text style={{ color: colors.ink, fontFamily: fonts.label }}>Add</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function Account() {
  const colors = usePalette();
  const { mode, setMode } = useTheme();
  const { jwt, me, db, setMe, signOut } = useSession();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const choose = async (next: 'light' | 'dark') => {
    setMode(next);
    await saveTheme(db, next);
  };

  const saveLabels = async (bankNames: string[], upiHandles: string[]) => {
    if (!jwt) return;
    setError(null);
    try {
      setMe(await patchMe(jwt, { bank_names: bankNames, upi_handles: upiHandles }));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Those names were not saved.');
    }
  };

  const mine = me?.user;

  return (
    <Screen action={<QuietButton label="Sign out" onPress={() => { void signOut(); router.replace('/sign-in'); }} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Logo size={36} />
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>Account</Text>
      </View>
      <Card>
        <Muted>Family</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 18 }}>{me?.family.name}</Text>
        <Muted>Invite code</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, letterSpacing: 1 }}>{me?.family.invite_code}</Text>
      </Card>
      <Card>
        {(me?.members ?? []).map((member) => (
          <View key={member.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{member.name}</Text>
              <Muted>{member.coverage ? `Up to ${shortDate(member.coverage)}` : 'No import yet'}</Muted>
            </View>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: memberColor(colors, member.colour), alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontFamily: fonts.label }}>{member.name.slice(0, 1)}</Text>
            </View>
          </View>
        ))}
      </Card>
      {mine ? (
        <Card>
          <Chips
            label="Your bank names"
            values={mine.bank_names ?? []}
            placeholder="Name on a bank row"
            onChange={(bank_names) => void saveLabels(bank_names, mine.upi_handles ?? [])}
          />
          <Chips
            label="Your UPI handles"
            values={mine.upi_handles ?? []}
            placeholder="name@okaxis"
            onChange={(upi_handles) => void saveLabels(mine.bank_names ?? [], upi_handles)}
          />
          <Muted>A one-word bank name matches only that payee. Two words match the name in order.</Muted>
        </Card>
      ) : null}
      {error ? <Text style={{ color: colors.coral, fontFamily: fonts.body }}>{error}</Text> : null}
      <Muted>Theme · saved on this phone</Muted>
      <View style={{ flexDirection: 'row', backgroundColor: colors.raised, borderRadius: 999, padding: 4 }}>
        {(['light', 'dark'] as const).map((option) => (
          <Pressable key={option} onPress={() => void choose(option)} style={{ flex: 1, borderRadius: 999, paddingVertical: 10, alignItems: 'center', backgroundColor: mode === option ? colors.surface : 'transparent' }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{option === 'light' ? 'Light' : 'Dark'}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
