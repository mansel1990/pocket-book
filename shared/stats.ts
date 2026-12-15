import { CATEGORIES, GROUPS, WEEKEND_CATEGORIES, deliveryApp, isBigOneOff } from './categories.js';
import { isRegularPayee } from './regulars.js';
import { formatInr, monthName, rangeLabel, shortDate, shortMonth, spanLabel } from './money.js';

export type Person = {
  id: string;
  name: string;
  colour: string;
  coverage: string | null;
};

export type Spend = {
  id: string;
  userId: string;
  amount: number;
  category: string;
  payee: string;
  payeeNorm: string;
  day: string;
};

export type Summary = {
  month: string | null;
  label: string;
  range: { from: string; to: string } | null;
  spent: number;
  spentLabel: string;
  showMark: boolean;
  segments: { userId: string; name: string; colour: string; amount: number; missing: boolean }[];
  usualByDay: number;
  paceText: string;
  forecastText: string | null;
  behindNote: string | null;
  categories: { category: string; total: number; split: { userId: string; amount: number }[] }[];
  members: { id: string; name: string; colour: string; coverage: string | null; behind: boolean; current: boolean }[];
};

export type Trends = {
  headline: string;
  rises: string | null;
  months: { month: string; letter: string; total: number; compared: boolean; groups: { name: string; total: number }[] }[];
  movers: { category: string; from: number; to: number; pct: number; spark: number[] }[];
};

export type Habits = {
  label: string;
  eatingOut: { headline: string; months: { letter: string; amount: number; peak: boolean }[] };
  delivery: {
    headline: string;
    apps: { name: string; total: number; orders: number }[];
    mealsPct: number;
    groceriesPct: number;
    averageOrder: number;
    detail: string;
  };
  weekend: { headline: string };
  small: { headline: string };
  whoPays: { category: string; total: number; split: { userId: string; name: string; colour: string; amount: number }[] }[];
};

function monthEnd(month: string): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, '0')}`;
}

function addMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const mon = Number(month.slice(5, 7));
  const next = new Date(Date.UTC(year, mon, 1));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthOf(day: string): string {
  return day.slice(0, 7);
}

function dayOf(day: string): number {
  return Number(day.slice(8, 10));
}

/** 0 is Sunday. The date is a calendar day, already in Asia/Kolkata. */
export function weekday(day: string): number {
  const year = Number(day.slice(0, 4));
  const mon = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  return new Date(Date.UTC(year, mon - 1, date)).getUTCDay();
}

export function fullMonths(people: Person[], earliest: string | null): string[] {
  const coverages = people.map((person) => person.coverage).filter((day): day is string => !!day);
  if (!coverages.length || !earliest) return [];
  const newest = coverages.reduce((a, b) => (a > b ? a : b));
  const newestMonth = monthOf(newest);
  const inProgress = newest < monthEnd(newestMonth);
  const months: string[] = [];
  for (let month = monthOf(earliest); month <= newestMonth; month = addMonth(month)) {
    if (inProgress && month === newestMonth) continue;
    const end = monthEnd(month);
    if (coverages.every((coverage) => coverage >= end)) months.push(month);
  }
  return months;
}

function sum(rows: Spend[]): number {
  return rows.reduce((total, row) => total + row.amount, 0);
}

function inMonth(rows: Spend[], month: string, throughDay?: number): Spend[] {
  return rows.filter((row) => monthOf(row.day) === month && (throughDay === undefined || dayOf(row.day) <= throughDay));
}

function usualByDay(months: string[], rows: Spend[], dayN: number): number {
  if (!months.length) return 0;
  const total = months.reduce((acc, month) => acc + sum(inMonth(rows, month, Math.min(dayN, dayOf(monthEnd(month))))), 0);
  return total / months.length;
}

function monthTotal(months: string[], rows: Spend[]): number {
  if (!months.length) return 0;
  return months.reduce((acc, month) => acc + sum(inMonth(rows, month)), 0) / months.length;
}

function pct(now: number, then: number): number {
  if (then === 0) return now === 0 ? 0 : 100;
  return Math.round(((now - then) / then) * 100);
}

export function buildSummary(input: {
  people: Person[];
  spends: Spend[];
  earliest: string | null;
  month?: string | null;
  viewUserId?: string | null;
}): Summary {
  const { people, spends, earliest } = input;
  const coverages = people.map((person) => person.coverage).filter((day): day is string => !!day);
  const newest = coverages.length ? coverages.reduce((a, b) => (a > b ? a : b)) : null;
  const month = input.month ?? (newest ? monthOf(newest) : null);
  const empty: Summary = {
    month: null,
    label: 'No imports yet',
    range: null,
    spent: 0,
    spentLabel: 'Spent so far',
    showMark: false,
    segments: [],
    usualByDay: 0,
    paceText: 'Import an Axio report to see this month.',
    forecastText: null,
    behindNote: null,
    categories: [],
    members: people.map((person) => ({ ...person, behind: false, current: false })),
  };
  if (!month || !newest) return empty;

  const from = `${month}-01`;
  const end = monthEnd(month);
  const headerTo = month === monthOf(newest) ? newest : end;
  const coveredOn = (person: Person): string | null => {
    if (!person.coverage || person.coverage < from) return null;
    if (person.coverage >= end) return end;
    return person.coverage;
  };
  const viewIds = input.viewUserId ? [input.viewUserId] : people.map((person) => person.id);
  const viewed = people.filter((person) => viewIds.includes(person.id));
  const missing = viewed.filter((person) => !coveredOn(person));
  const ready = viewed.filter((person) => coveredOn(person));
  const paceDates = ready.map((person) => coveredOn(person)!);
  const own = input.viewUserId ? coveredOn(viewed[0]) : null;
  const paceTo = input.viewUserId ? (own ?? headerTo) : (paceDates.length ? paceDates.reduce((a, b) => (a < b ? a : b)) : headerTo);
  const rangeTo = input.viewUserId && own ? own : headerTo;
  const through = dayOf(paceTo);
  const datesDiffer = !input.viewUserId && paceTo < headerTo;
  const everyoneCurrent = people.every((person) => person.coverage && person.coverage >= headerTo);
  const full = fullMonths(people, earliest);
  const forUsers = (ids: string[]) => spends.filter((row) => ids.includes(row.userId));
  const readyIds = ready.map((person) => person.id);
  const shown = inMonth(forUsers(readyIds), month, through);
  const spent = sum(shown);
  const usual = usualByDay(full, forUsers(readyIds), through);
  const onlyOne = ready.length === 1 && viewed.length > 1;
  const who = input.viewUserId ? `${viewed[0]?.name ?? 'Their'}'s` : onlyOne ? `${ready[0].name}'s` : 'your';
  const delta = spent - usual;
  const paceWhen = datesDiffer ? `up to ${shortDate(paceTo)}` : `by the ${through}`;
  const paceText = full.length
    ? `${delta < 0 ? `${formatInr(-delta)} under` : `${formatInr(delta)} over`} ${who} usual ${formatInr(usual)} ${paceWhen}${datesDiffer || missing.length ? '' : ' (black mark)'}`
    : 'A usual month appears after a full month is imported.';
  let forecastText: string | null = null;
  const familyBlocked = !input.viewUserId && !everyoneCurrent;
  const personBlocked = !!input.viewUserId && missing.length > 0;
  if (!familyBlocked && !personBlocked && usual > 0 && full.length) {
    const heading = (spent / usual) * monthTotal(full, forUsers(input.viewUserId ? viewIds : people.map((person) => person.id)));
    forecastText = `Heading for about ${formatInr(heading)} by ${shortDate(end)} (usual month ${formatInr(monthTotal(full, forUsers(input.viewUserId ? viewIds : people.map((person) => person.id))))})`;
  } else if (!input.viewUserId && missing.length) {
    forecastText = `Family total and forecast update when ${missing.map((person) => person.name).join(' and ')} imports.`;
  }
  const partial = viewed.filter((person) => {
    const covered = coveredOn(person);
    return covered && covered < headerTo;
  });
  const behindNote = missing.length
    ? `${missing.map((person) => person.coverage ? `${person.name}'s spends stop at ${shortDate(person.coverage)}` : `${person.name} has not imported yet`).join('. ')}. ${monthName(month)} shows only ${ready.map((person) => person.name).join(' and ') || 'nobody'}'s spends until they share their Axio report.`
    : datesDiffer
      ? `${partial.map((person) => `${person.name}'s spends stop at ${shortDate(person.coverage!)}`).join('. ')}.`
      : null;

  const segments = viewed.map((person) => {
    const absent = !coveredOn(person);
    const amount = absent
      ? usualByDay(full, forUsers([person.id]), through)
      : sum(shown.filter((row) => row.userId === person.id));
    return { userId: person.id, name: person.name, colour: person.colour, amount, missing: absent };
  });

  const byCategory = new Map<string, Map<string, number>>();
  for (const row of shown) {
    const split = byCategory.get(row.category) ?? new Map<string, number>();
    split.set(row.userId, (split.get(row.userId) ?? 0) + row.amount);
    byCategory.set(row.category, split);
  }
  const categories = [...byCategory.entries()]
    .map(([category, split]) => ({
      category,
      total: [...split.values()].reduce((a, b) => a + b, 0),
      split: [...split.entries()].map(([userId, amount]) => ({ userId, amount })),
    }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  const viewingBehind = !!input.viewUserId && missing.length > 0;
  return {
    month,
    label: rangeLabel(from, rangeTo),
    range: { from, to: rangeTo },
    spent: viewingBehind ? 0 : spent,
    spentLabel: viewingBehind ? 'Not imported' : onlyOne ? `Spent so far · ${ready[0].name} only` : 'Spent so far',
    showMark: missing.length === 0 && full.length > 0,
    segments: viewingBehind ? [] : segments,
    usualByDay: viewingBehind ? 0 : usual,
    paceText: viewingBehind ? `Last import ${viewed[0].coverage ? shortDate(viewed[0].coverage) : 'never'}. Ask ${viewed[0].name} to share their Axio report.` : paceText,
    forecastText: viewingBehind ? null : forecastText,
    behindNote: input.viewUserId && missing.length === 0 ? null : behindNote,
    categories: viewingBehind ? [] : categories,
    members: people.map((person) => ({
      id: person.id,
      name: person.name,
      colour: person.colour,
      coverage: person.coverage,
      behind: !person.coverage || person.coverage < headerTo,
      current: !!person.coverage && person.coverage >= headerTo,
    })),
  };
}

function chartMonths(full: string[]): string[] {
  if (!full.length) return [];
  const year = full[full.length - 1].slice(0, 4);
  const fromJanuary = full.filter((month) => month >= `${year}-01`);
  return fromJanuary.length ? fromJanuary : full;
}

export function buildTrends(input: {
  people: Person[];
  spends: Spend[];
  earliest: string | null;
  regularPayees: Set<string>;
  viewUserId?: string | null;
}): Trends {
  const ids = input.viewUserId ? [input.viewUserId] : input.people.map((person) => person.id);
  const rows = input.spends.filter(
    (row) => ids.includes(row.userId) && !isBigOneOff(row.amount, row.category, isRegularPayee(input.regularPayees, row.payeeNorm)),
  );
  const full = fullMonths(input.people, input.earliest);
  const shown = chartMonths(full);
  const last = full.slice(-3);
  const before = full.slice(-6, -3);
  const nameOf = input.viewUserId ? input.people.find((person) => person.id === input.viewUserId)?.name ?? 'This view' : 'Family';
  if (last.length < 3 || before.length < 3) {
    return {
      headline: `${nameOf} needs six full months before the comparison. ${full.length} so far.`,
      rises: null,
      months: shown.map((month) => ({
        month,
        letter: shortMonth(month).slice(0, 1),
        total: sum(inMonth(rows, month)),
        compared: last.includes(month),
        groups: GROUPS.map((group) => ({
          name: group.name,
          total: sum(inMonth(rows, month).filter((row) => (group.categories as readonly string[]).includes(row.category))),
        })),
      })),
      movers: [],
    };
  }
  const avg = (months: string[], category?: string) => {
    const selected = months.flatMap((month) => inMonth(rows, month)).filter((row) => !category || row.category === category);
    return sum(selected) / months.length;
  };
  const recent = avg(last);
  const prior = avg(before);
  const change = pct(recent, prior);
  const headline = `${spanLabel(last)} ran ${formatInr(recent)} a month, ${Math.abs(change)}% ${change >= 0 ? 'above' : 'below'} ${spanLabel(before)} (${formatInr(prior)}).`;
  const groupMoves = GROUPS.map((group) => {
    const amount = (months: string[]) =>
      sum(months.flatMap((month) => inMonth(rows, month)).filter((row) => (group.categories as readonly string[]).includes(row.category))) / months.length;
    return { name: group.name, from: amount(before), to: amount(last) };
  }).sort((a, b) => b.to - b.from - (a.to - a.from));
  const rising = groupMoves.filter((group) => group.to > group.from);
  const rises = rising.length
    ? `Biggest rises: ${rising[0].name} ${formatInr(rising[0].from)} → ${formatInr(rising[0].to)}${rising[1] ? ` and ${rising[1].name} ${formatInr(rising[1].from)} → ${formatInr(rising[1].to)}` : ''} a month.`
    : null;
  const sparkMonths = full.slice(-11);
  const movers = CATEGORIES.filter((category) => category !== 'Uncategorised')
    .map((category) => {
      const from = avg(before, category);
      const to = avg(last, category);
      return {
        category,
        from,
        to,
        pct: pct(to, from),
        spark: sparkMonths.map((month) => sum(inMonth(rows, month).filter((row) => row.category === category))),
        delta: Math.abs(to - from),
      };
    })
    .filter((row) => row.from + row.to > 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 6)
    .map(({ delta: _delta, ...row }) => row);

  return {
    headline,
    rises,
    months: shown.map((month) => ({
      month,
      letter: shortMonth(month).slice(0, 1),
      total: sum(inMonth(rows, month)),
      compared: last.includes(month),
      groups: GROUPS.map((group) => ({
        name: group.name,
        total: sum(inMonth(rows, month).filter((row) => (group.categories as readonly string[]).includes(row.category))),
      })),
    })),
    movers,
  };
}

function eachDay(from: string, to: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

export function buildHabits(input: { people: Person[]; spends: Spend[]; earliest: string | null }): Habits {
  const full = fullMonths(input.people, input.earliest);
  const last = full.at(-1);
  const year = last ? last.slice(0, 4) : null;
  const months = year ? full.filter((month) => month.startsWith(year)) : [];
  const rows = input.spends.filter((row) => months.includes(monthOf(row.day)));
  const label = months.length ? `${shortMonth(months[0])}–${shortMonth(months[months.length - 1])}` : 'No full months yet';
  const eating = months.map((month) => sum(inMonth(rows, month).filter((row) => row.category === 'Food & dining')));
  const peak = Math.max(0, ...eating);
  const usual = eating.length ? eating.reduce((a, b) => a + b, 0) / eating.length : 0;
  const peakMonth = months[eating.indexOf(peak)] ?? months[0];
  const deliveryRows = rows.flatMap((row) => {
    const app = deliveryApp(row.payeeNorm);
    return app ? [{ ...row, app: app.name, meals: app.meals }] : [];
  });
  const deliveryTotal = deliveryRows.reduce((total, row) => total + row.amount, 0);
  const apps = ['Swiggy', 'Blinkit', 'Zomato', 'Licious', 'Instamart', 'Zepto'].map((name) => {
    const matching = deliveryRows.filter((row) => row.app === name);
    return { name, total: matching.reduce((total, row) => total + row.amount, 0), orders: matching.length };
  }).filter((app) => app.orders > 0);
  const meals = deliveryRows.filter((row) => row.meals).reduce((total, row) => total + row.amount, 0);
  const mealsPct = deliveryTotal ? Math.round((meals / deliveryTotal) * 100) : 0;
  const groceriesPct = deliveryTotal ? 100 - mealsPct : 0;
  const averageOrder = deliveryRows.length ? deliveryTotal / deliveryRows.length : 0;
  const windowDays = months.length ? eachDay(`${months[0]}-01`, monthEnd(months[months.length - 1])) : [];
  const weekendDays = windowDays.filter((day) => weekday(day) === 0 || weekday(day) === 6);
  const weekDays = windowDays.filter((day) => weekday(day) !== 0 && weekday(day) !== 6);
  const outing = (day: string) =>
    rows.filter((row) => row.day === day && (WEEKEND_CATEGORIES as readonly string[]).includes(row.category)).reduce((total, row) => total + row.amount, 0);
  const weekendAvg = weekendDays.length ? weekendDays.reduce((total, day) => total + outing(day), 0) / weekendDays.length : 0;
  const weekdayAvg = weekDays.length ? weekDays.reduce((total, day) => total + outing(day), 0) / weekDays.length : 0;
  const small = rows.filter((row) => row.amount < 200);
  const smallTotal = small.reduce((total, row) => total + row.amount, 0);
  const who = CATEGORIES.map((category) => {
    const matching = rows.filter((row) => row.category === category);
    const split = input.people.map((person) => ({
      userId: person.id,
      name: person.name,
      colour: person.colour,
      amount: matching.filter((row) => row.userId === person.id).reduce((total, row) => total + row.amount, 0),
    }));
    return { category, total: split.reduce((total, person) => total + person.amount, 0), split };
  }).filter((row) => row.total > 0).sort((a, b) => b.total - a.total);

  return {
    label,
    eatingOut: {
      headline: peakMonth
        ? `${monthName(peakMonth)} was the peak at ${formatInr(peak)}; a usual month is ${formatInr(usual)}`
        : 'Eating out shows up after a full month.',
      months: months.map((month, index) => ({ letter: shortMonth(month).slice(0, 1), amount: eating[index], peak: eating[index] === peak && peak > 0 })),
    },
    delivery: {
      headline: months.length
        ? `${formatInr(deliveryTotal)} over ${deliveryRows.length} orders, about ${formatInr(deliveryTotal / months.length)} a month`
        : 'No delivery orders in a full month yet.',
      apps,
      mealsPct,
      groceriesPct,
      averageOrder,
      detail: `Meals (Swiggy, Zomato) ${mealsPct}% · quick groceries (Blinkit, Zepto, Instamart, Licious) ${groceriesPct}%. Average order ${formatInr(averageOrder)}.`,
    },
    weekend: {
      headline: `${formatInr(weekendAvg)} a weekend day vs ${formatInr(weekdayAvg)} a weekday (${pct(weekendAvg, weekdayAvg) >= 0 ? '+' : ''}${pct(weekendAvg, weekdayAvg)}%)`,
    },
    small: {
      headline: months.length
        ? `In ${months.length} months (${label}), ${small.length} spends under ₹200 added up to ${formatInr(smallTotal)}: about ${Math.round(small.length / months.length)} a month`
        : 'Small spends show up after a full month.',
    },
    whoPays: who,
  };
}
