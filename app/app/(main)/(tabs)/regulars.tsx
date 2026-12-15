import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CATEGORIES } from '../../../../shared/categories';
import { getRegulars, patchTransaction, type Regulars } from '../../../src/api';
import { cached } from '../../../src/db';
import { useSession } from '../../../src/session';
import { fonts, usePalette } from '../../../src/theme';
import { Amount, Card, formatInr, Muted, Screen } from '../../../src/ui';

export default function RegularsScreen() {
  const colors = usePalette();
  const { jwt, db } = useSession();
  const [data, setData] = useState<Regulars | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!jwt) return;
    try {
      setData(await cached(db, 'regulars', () => getRegulars(jwt), setData));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Regulars');
    }
  }, [db, jwt]);

  useEffect(() => { void load(); }, [load]);

  const answer = async (category: string) => {
    if (!jwt || !data?.question) return;
    try {
      await patchTransaction(jwt, data.question.transactionId, category, true, true);
      setSaved(category);
      setMore(false);
      await db.runAsync('delete from cache where key = ?', 'regulars');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That answer was not saved.');
    }
  };

  return (
    <Screen loading={!data && !error}>
      <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>Regulars</Text>
      {error ? <Muted>{error}</Muted> : null}
      <Card>
        <Muted>On repeat</Muted>
        <Amount value={data?.monthlyCost ?? 0} />
        <Muted>{data?.headline ?? 'a month, before anyone decides to spend'}</Muted>
      </Card>
      {data?.question ? (
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: colors.ink, fontFamily: fonts.label, flex: 1 }}>{data.question.payee}</Text>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{formatInr(data.question.amount)}</Text>
          </View>
          {saved ? <Muted>Saved as {saved}. Every matching payment will go there.</Muted> : <Muted>{data.question.prompt}</Muted>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(more ? CATEGORIES : data.question.options).map((option) => (
              <Pressable key={option} onPress={() => option === 'Something else' ? setMore(true) : void answer(option)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: colors.raised }}>
                <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{option}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : null}
      <Card style={{ paddingVertical: 4 }}>
        {(data?.items ?? []).map((item) => (
          <View key={item.payee + item.frequency} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
            <View>
              <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{item.payee}</Text>
              <Muted>{item.frequency} · {item.category}</Muted>
            </View>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{formatInr(item.amount)}</Text>
          </View>
        ))}
      </Card>
      <Text style={{ color: colors.muted, fontFamily: fonts.label }}>Big one-offs this year · kept out of trend averages</Text>
      <Card style={{ paddingVertical: 4 }}>
        {(data?.big ?? []).map((item) => (
          <View key={item.payee + item.dateLabel + item.amount} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
            <View>
              <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{item.payee}</Text>
              <Muted>{item.dateLabel} · {item.category}</Muted>
            </View>
            <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{formatInr(item.amount)}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}
