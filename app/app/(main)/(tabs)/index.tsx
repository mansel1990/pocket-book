import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getSummary, type Summary } from '../../../src/api';
import { cached } from '../../../src/db';
import { useHousehold } from '../../../src/household';
import { useSession } from '../../../src/session';
import { fonts, memberColor, usePalette } from '../../../src/theme';
import { Amount, Card, formatInr, Logo, MainButton, Muted, Pills, Screen, SplitBar } from '../../../src/ui';

export default function Home() {
  const colors = usePalette();
  const router = useRouter();
  const { jwt, db, me } = useSession();
  const { view, setView } = useHousehold();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tip, setTip] = useState(false);

  const load = useCallback(async () => {
    if (!jwt) return;
    try {
      const body = await cached(db, `summary:${view}`, () => getSummary(jwt, view), setSummary);
      setSummary(body);
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Home');
    }
  }, [db, jwt, view]);

  useEffect(() => { void load(); }, [load]);

  const members = me?.members ?? [];
  const options = [{ id: 'family', label: 'Family' }, ...members.map((member) => ({ id: member.id, label: member.name.trim().split(/\s+/)[0] }))];
  const top = summary?.categories[0]?.total ?? 1;

  return (
    <Screen loading={!summary && !error} action={<MainButton label="Import from Axio" onPress={() => router.push('/import')} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Account" onPress={() => router.push('/account')}>
          <Logo size={40} />
        </Pressable>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 18 }}>{summary?.label ?? 'Home'}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Data freshness" onPress={() => setTip((open) => !open)} style={{ flexDirection: 'row', gap: 6 }}>
          {(summary?.members ?? members).map((member) => {
            const behind = 'behind' in member ? member.behind : false;
            return (
              <View key={member.id} style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: behind ? colors.coral : memberColor(colors, member.colour) }}>
                <Text style={{ color: '#fff', fontFamily: fonts.label, fontSize: 11 }}>{behind ? '!' : member.name.slice(0, 1)}</Text>
              </View>
            );
          })}
        </Pressable>
      </View>
      {tip ? (
        <Muted>
          {(summary?.members ?? []).map((member) => `${member.name} ${member.coverage ? `up to ${member.coverage}` : 'has not imported'}${member.behind ? ' · behind' : ''}`).join('\n')}
        </Muted>
      ) : null}
      <Pills options={options} value={view} onChange={setView} />
      {error ? <Muted>{error}</Muted> : null}
      {summary?.behindNote ? (
        <Card>
          <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{summary.behindNote.split('.')[0]}</Text>
          <Muted>{summary.behindNote.split('.').slice(1).join('.').trim()}</Muted>
        </Card>
      ) : null}
      <Card>
        <Muted>{summary?.spentLabel ?? 'Spent so far'}</Muted>
        {summary?.spentLabel === 'Not imported' ? <Amount value="Not imported" size={28} /> : <Amount value={summary?.spent ?? 0} />}
        <SplitBar
          showMark={summary?.showMark}
          mark={summary?.usualByDay}
          segments={(summary?.segments ?? []).map((segment) => ({
            amount: segment.amount,
            color: memberColor(colors, segment.colour),
            missing: segment.missing,
          }))}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {(summary?.segments ?? []).map((segment) => (
            <Text key={segment.userId} style={{ color: colors.muted, fontFamily: fonts.label, fontSize: 13 }}>
              {segment.missing ? `${segment.name}: not imported` : `${segment.name} ${formatInr(segment.amount)}`}
            </Text>
          ))}
        </View>
        <Text style={{ color: colors.ink, fontFamily: fonts.body, fontSize: 15 }}>{summary?.paceText}</Text>
        {summary?.forecastText ? <Muted>{summary.forecastText}</Muted> : null}
      </Card>
      <Text style={{ color: colors.muted, fontFamily: fonts.label }}>By category</Text>
      {(summary?.categories ?? []).map((category) => (
        <View key={category.category} style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{category.category}</Text>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, fontVariant: ['tabular-nums'] }}>{formatInr(category.total)}</Text>
          </View>
          <View style={{ flexDirection: 'row', height: 8, width: `${Math.max(8, (category.total / top) * 100)}%`, borderRadius: 4, overflow: 'hidden' }}>
            {category.split.map((part) => {
              const person = (summary?.members ?? []).find((member) => member.id === part.userId);
              return <View key={part.userId} style={{ flex: part.amount, backgroundColor: memberColor(colors, person?.colour ?? 'member1') }} />;
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}
