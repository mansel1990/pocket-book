import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, Switch, Text, View } from 'react-native';
import { CATEGORIES } from '../../../../shared/categories';
import { allowsPayeeRule } from '../../../../shared/payeeRule';
import { getTransactions, getTrends, patchTransaction, type CategorySheet, type Trends } from '../../../src/api';
import { cached } from '../../../src/db';
import { useHousehold } from '../../../src/household';
import { useSession } from '../../../src/session';
import { fonts, memberColor, usePalette } from '../../../src/theme';
import { Card, formatInr, Muted, Pills, Screen } from '../../../src/ui';

export default function TrendsScreen() {
  const colors = usePalette();
  const { jwt, db, me } = useSession();
  const { view, setView } = useHousehold();
  const [trends, setTrends] = useState<Trends | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<CategorySheet | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [always, setAlways] = useState(true);
  const [monthNote, setMonthNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!jwt) return;
    try {
      setTrends(await cached(db, `trends:${view}`, () => getTrends(jwt, view), setTrends));
      setError(null);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load Trends');
    }
  }, [db, jwt, view]);

  useEffect(() => { void load(); }, [load]);

  const openCategory = async (category: string) => {
    if (!jwt || !trends) return;
    const coverage = (me?.members ?? []).map((member) => member.coverage).filter((day): day is string => !!day).sort().at(-1);
    const month = coverage?.slice(0, 7);
    if (!month) return;
    setPicked(category);
    setOpenId(null);
    setAlways(true);
    try {
      const body = await cached(db, `tx:${category}:${month}:${view}`, () => getTransactions(jwt, category, month, view), setSheet);
      setSheet(body);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load this category');
    }
  };

  const save = async (id: string, category: string, payee: string) => {
    if (!jwt) return;
    try {
      await patchTransaction(jwt, id, category, true, allowsPayeeRule(payee) && always);
      setOpenId(null);
      if (picked) await openCategory(picked);
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'That change was not saved. The rows already stored are unchanged.');
    }
  };

  const max = Math.max(1, ...(trends?.months.map((month) => month.total) ?? [1]));
  const options = [{ id: 'family', label: 'Family' }, ...(me?.members ?? []).map((member) => ({ id: member.id, label: member.name }))];
  const who = view === 'family' ? 'Family' : me?.members.find((member) => member.id === view)?.name ?? 'Family';

  return (
    <Screen loading={!trends && !error}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 28 }}>Trends</Text>
        <Text style={{ color: colors.muted, fontFamily: fonts.label }}>{who}</Text>
      </View>
      <Pills options={options} value={view} onChange={setView} />
      {error ? <Muted>{error}</Muted> : null}
      <Card>
        <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 20, lineHeight: 26 }}>{trends?.headline}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 140, gap: 4, marginTop: 8 }}>
          {(trends?.months ?? []).map((month) => (
            <Pressable key={month.month} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }} onPress={() => setMonthNote(`${month.letter} · ${formatInr(month.total)}\n${month.groups.map((group) => `${group.name} ${formatInr(group.total)}`).join('\n')}`)}>
              <View style={{ width: '70%', height: `${Math.max(4, (month.total / max) * 100)}%`, backgroundColor: month.compared ? colors.accent : colors.tint, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              <Text style={{ color: colors.muted, fontFamily: fonts.label, fontSize: 11, marginTop: 4 }}>{month.letter}</Text>
            </Pressable>
          ))}
        </View>
        {monthNote ? <Muted>{monthNote}</Muted> : null}
        {trends?.rises ? <Muted>{trends.rises}</Muted> : null}
      </Card>
      <Text style={{ color: colors.muted, fontFamily: fonts.label }}>What moved</Text>
      {(trends?.movers ?? []).map((mover) => (
        <Pressable key={mover.category} onPress={() => void openCategory(mover.category)}>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{mover.category}</Text>
                <Muted>{formatInr(mover.from)} → {formatInr(mover.to)} a month</Muted>
              </View>
              <Spark values={mover.spark} color={colors.accent} />
              <Text style={{ color: mover.pct > 0 ? colors.coral : colors.accent, fontFamily: fonts.label, width: 64, textAlign: 'right' }}>
                {mover.pct > 0 ? '▲' : '▼'} {Math.abs(mover.pct)}%
              </Text>
            </View>
          </Card>
        </Pressable>
      ))}
      <Modal visible={!!sheet} animationType="slide" transparent onRequestClose={() => setSheet(null)}>
        <Pressable style={{ flex: 1, backgroundColor: '#0F232688' }} onPress={() => setSheet(null)} />
        <View style={{ backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, gap: 12, maxHeight: '80%' }}>
          <Text style={{ color: colors.ink, fontFamily: fonts.heading, fontSize: 20 }}>{sheet?.category}</Text>
          <Muted>{sheet ? formatInr(sheet.total) : ''}</Muted>
          {(sheet?.items ?? []).slice(0, 12).map((item) => (
            <View key={item.id} style={{ gap: 8 }}>
              <Pressable onPress={() => { setOpenId(openId === item.id ? null : item.id); setAlways(allowsPayeeRule(item.payee)); }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{item.payee}</Text>
                    <Muted>{item.day.slice(8)} {item.name}{item.ruled ? ' · always for this payee' : ''}</Muted>
                  </View>
                  <Text style={{ color: colors.ink, fontFamily: fonts.label }}>{formatInr(item.amount)}</Text>
                </View>
              </Pressable>
              {openId === item.id ? (
                <View style={{ gap: 8 }}>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {CATEGORIES.map((category) => (
                      <Pressable key={category} onPress={() => void save(item.id, category, item.payee)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 999, backgroundColor: category === item.category ? colors.accent : colors.raised }}>
                        <Text style={{ color: category === item.category ? colors.onAccent : colors.ink, fontFamily: fonts.label, fontSize: 13 }}>{category}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {allowsPayeeRule(item.payee) ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                      <Text style={{ color: colors.ink, fontFamily: fonts.label }}>Always for this payee</Text>
                      <Switch value={always} onValueChange={setAlways} trackColor={{ true: colors.accent }} />
                    </View>
                  ) : <Muted>This changes only this row.</Muted>}
                </View>
              ) : null}
            </View>
          ))}
          {sheet && sheet.items.length === 0 ? <Muted>No spends here yet.</Muted> : null}
        </View>
      </Modal>
    </Screen>
  );
}

function Spark({ values, color }: { values: number[]; color: string }) {
  const max = Math.max(1, ...values);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 28, width: 70, gap: 2 }}>
      {values.map((value, index) => (
        <View key={index} style={{ flex: 1, height: Math.max(2, (value / max) * 28), backgroundColor: color, borderRadius: 2 }} />
      ))}
    </View>
  );
}
