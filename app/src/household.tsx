import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useSession } from './session';

type Household = { view: string; setView: (view: string) => void };

const HouseholdContext = createContext<Household>({ view: 'family', setView: () => {} });

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const { db } = useSession();
  const [view, setViewState] = useState('family');
  useEffect(() => {
    db.getFirstAsync<{ value: string }>('select value from prefs where key = ?', 'view').then((row) => {
      if (row?.value) setViewState(row.value);
    }).catch(() => {});
  }, [db]);
  const setView = (next: string) => {
    setViewState(next);
    db.runAsync('insert into prefs (key, value) values (?, ?) on conflict(key) do update set value = excluded.value', 'view', next).catch(() => {});
  };
  return <HouseholdContext.Provider value={{ view, setView }}>{children}</HouseholdContext.Provider>;
}

export function useHousehold(): Household {
  return useContext(HouseholdContext);
}
