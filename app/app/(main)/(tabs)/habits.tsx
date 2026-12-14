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
      setHabits(await cached(db, 'habits', () => getHabits(jwt)));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Habits');
    }
  }, [db, jwt]);

  useEffect(() => { void load(); }, [load]);
  const peak = Math.max(1, ...(habits?.eatingOut.months.map((month) => month.amount) ?? [1]));
  const topApp = habits?.delivery.apps[0]?.total ?? 1;

  return (
    <Screen>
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
          <View key={row.category} style={{ gap: 4 }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, fontSize: 14 }}>{row.category}</Text>
            <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' }}>
              {row.split.filter((part) => part.amount > 0).map((part) => (
                <View key={part.userId} style={{ flex: part.amount, backgroundColor: memberColor(colors, part.colour) }} />
              ))}
            </View>
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {(me?.members ?? []).map((member) => (
            <Text key={member.id} style={{ color: colors.muted, fontFamily: fonts.label, fontSize: 13 }}>{member.name}</Text>
          ))}
        </View>
      </Card>
    </Screen>
  );
}
