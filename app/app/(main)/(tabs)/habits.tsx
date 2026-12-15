import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { getHabits, type Habits } from '../../../src/api';
import { cached } from '../../../src/db';
import { useSession } from '../../../src/session';
import { fonts, memberColor, usePalette } from '../../../src/theme';
import { Card, formatInr, Muted, Screen } from '../../../src/ui';

export default function HabitsScreen() {
  const colors = usePalette();
  const { jwt, db, me } = useSession();
  const [habits, setHabits] = useState<Habits | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!jwt) return;
    try {
      setHabits(await cached(db, 'habits', () => getHabits(jwt), setHabits));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Habits');
    }
  }, [db, jwt]);

  useEffect(() => { void load(); }, [load]);
  const peak = Math.max(1, ...(habits?.eatingOut.months.map((month) => month.amount) ?? [1]));
  const topApp = habits?.delivery.apps[0]?.total ?? 1;

  return (
    <Screen loading={!habits && !error}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>Habits</Text>
        <Text style={{ color: colors.muted, fontFamily: fonts.label }}>{habits?.label}</Text>
      </View>
      {error ? <Muted>{error}</Muted> : null}
      <Card>
        <Muted>Eating out, by month</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 18 }}>{habits?.eatingOut.headline}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 80, gap: 3 }}>
          {(habits?.eatingOut.months ?? []).map((month, index) => (
            <View key={index} style={{ flex: 1, height: `${(month.amount / peak) * 100}%`, backgroundColor: month.peak ? colors.coral : colors.accent, borderRadius: 3 }} />
          ))}
        </View>
      </Card>
      <Card>
        <Muted>Delivery apps · {habits?.label}</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 18 }}>{habits?.delivery.headline}</Text>
        {(habits?.delivery.apps ?? []).map((app) => (
          <View key={app.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ width: 84, color: colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{app.name}</Text>
            <View style={{ flex: 1, height: 8, backgroundColor: colors.raised, borderRadius: 4 }}>
              <View style={{ width: `${(app.total / topApp) * 100}%`, height: 8, backgroundColor: colors.accent, borderRadius: 4 }} />
            </View>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{formatInr(app.total)}</Text>
          </View>
        ))}
        <Muted>{habits?.delivery.detail}</Muted>
      </Card>
      <Card>
        <Muted>Weekends</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 18 }}>{habits?.weekend.headline}</Text>
        <Muted>Food, groceries, shopping and outings per day</Muted>
      </Card>
      <Card>
        <Muted>Small spends</Muted>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 18 }}>{habits?.small.headline}</Text>
      </Card>
      <Card>
        <Muted>Who pays for what</Muted>
        {(habits?.whoPays ?? []).map((row) => (
          <View key={row.category} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
            <Text numberOfLines={1} style={{ width: 96, color: colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{row.category}</Text>
            <View style={{ flex: 1, flexDirection: 'row', gap: 2, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.raised }}>
              {row.split.filter((part) => part.amount > 0).map((part) => (
                <View key={part.userId} style={{ flex: part.amount, backgroundColor: memberColor(colors, part.colour) }} />
              ))}
            </View>
            <Text style={{ width: 56, textAlign: 'right', color: colors.ink, fontFamily: fonts.label, fontSize: 13, fontVariant: ['tabular-nums'] }}>{formatInr(row.total)}</Text>
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 4 }}>
          {(me?.members ?? []).map((member) => {
            const paid = (habits?.whoPays ?? []).reduce((sum, row) => sum + (row.split.find((part) => part.userId === member.id)?.amount ?? 0), 0);
            return (
              <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: memberColor(colors, member.colour) }} />
                <Text style={{ color: colors.muted, fontFamily: fonts.label, fontSize: 13 }}>
                  {member.name.trim().split(/\s+/)[0]} {formatInr(paid)}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>
    </Screen>
  );
}
