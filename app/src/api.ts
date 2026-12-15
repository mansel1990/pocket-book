import { File } from 'expo-file-system';
import { apiBaseUrl } from './config';

export type Member = {
  id: string;
  name: string;
  colour: string;
  coverage: string | null;
  bank_names: string[];
};

export type Me = {
  user: { id: string; username: string; name: string; bank_names: string[]; upi_handles: string[] };
  family: { id: string; name: string; invite_code: string };
  members: Member[];
};

export type AuthInput = {
  mode: 'signin' | 'signup';
  username: string;
  password: string;
  name?: string;
  bank_name?: string;
  invite_code?: string;
  family_name?: string;
};

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function errorMessage(body: unknown, status: number): string {
  if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') {
    return body.message.replace(/^[a-z_.0-9]+: /, '');
  }
  return `Request failed (${status})`;
}

async function request(path: string, jwt: string | null, init?: RequestInit): Promise<unknown> {
  const headers = new Headers(init?.headers);
  if (jwt) headers.set('Authorization', `Bearer ${jwt}`);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await fetch(`${apiBaseUrl()}${path}`, { ...init, headers });
  const body = await readBody(response);
  if (!response.ok) throw new Error(errorMessage(body, response.status));
  return body;
}

export async function authenticate(input: AuthInput): Promise<{ jwt: string; me: Me }> {
  const body = await request('/api/auth/password', null, { method: 'POST', body: JSON.stringify(input) }) as {
    jwt?: string;
    user?: Me['user'];
    family?: Me['family'] & { colour?: string };
  };
  if (!body.jwt || !body.user || !body.family) throw new Error('Sign-in response was incomplete');
  const me = await getMe(body.jwt);
  return { jwt: body.jwt, me };
}

export function getMe(jwt: string): Promise<Me> {
  return request('/api/me', jwt) as Promise<Me>;
}

export function patchMe(jwt: string, body: { bank_names: string[]; upi_handles: string[] }): Promise<Me> {
  return request('/api/me', jwt, { method: 'PATCH', body: JSON.stringify(body) }) as Promise<Me>;
}

export function getSummary(jwt: string, view: string, month?: string): Promise<Summary> {
  const query = new URLSearchParams({ view });
  if (month) query.set('month', month);
  return request(`/api/summary?${query}`, jwt) as Promise<Summary>;
}

export function getTrends(jwt: string, view: string): Promise<Trends> {
  return request(`/api/trends?view=${encodeURIComponent(view)}`, jwt) as Promise<Trends>;
}

export function getHabits(jwt: string): Promise<Habits> {
  return request('/api/habits', jwt) as Promise<Habits>;
}

export function getRegulars(jwt: string): Promise<Regulars> {
  return request('/api/regulars', jwt) as Promise<Regulars>;
}

export function getReview(jwt: string): Promise<{ items: ReviewItem[] }> {
  return request('/api/review', jwt) as Promise<{ items: ReviewItem[] }>;
}

export function answerReview(jwt: string, id: string, choice: string, makeRule = true): Promise<unknown> {
  return request(`/api/review/${id}`, jwt, {
    method: 'POST',
    body: JSON.stringify({ choice, make_rule: makeRule }),
  });
}

export function getTransactions(jwt: string, category: string, month: string, view: string): Promise<CategorySheet> {
  const query = new URLSearchParams({ category, month, view });
  return request(`/api/transactions?${query}`, jwt) as Promise<CategorySheet>;
}

export function patchTransaction(jwt: string, id: string, category: string, isExpense: boolean, applyToPayee: boolean): Promise<unknown> {
  return request(`/api/transactions/${id}`, jwt, {
    method: 'PATCH',
    body: JSON.stringify({ category, is_expense: isExpense, apply_to_payee: applyToPayee }),
  });
}

export async function importFile(jwt: string, file: { uri: string; name: string; type: string }): Promise<ImportResult> {
  // Expo's fetch can't send React Native's { uri } file parts ("Unsupported FormDataPart").
  // It accepts any part with name, type and bytes(), so read the file with expo-file-system.
  const uri = file.uri.startsWith('/') ? `file://${file.uri}` : file.uri;
  const source = new File(uri);
  const body = new FormData();
  body.append('file', {
    name: file.name || source.name || 'axio-export',
    type: file.type || 'application/octet-stream',
    bytes: () => source.bytes(),
  } as unknown as Blob);
  return request('/api/import', jwt, { method: 'POST', body }) as Promise<ImportResult>;
}

export function importUrl(jwt: string, url: string): Promise<ImportResult> {
  return request('/api/import', jwt, { method: 'POST', body: JSON.stringify({ url }) }) as Promise<ImportResult>;
}

export type Summary = {
  month: string | null;
  label: string;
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
  delivery: { headline: string; apps: { name: string; total: number; orders: number }[]; detail: string };
  weekend: { headline: string };
  small: { headline: string };
  whoPays: { category: string; total: number; split: { userId: string; name: string; colour: string; amount: number }[] }[];
};

export type Regulars = {
  monthlyCost: number;
  headline: string;
  question: { transactionId: string; payee: string; amount: number; category: string; prompt: string; options: string[] } | null;
  items: { payee: string; frequency: string; amount: number; category: string }[];
  big: { payee: string; amount: number; category: string; dateLabel: string; name: string }[];
};

export type ReviewItem = {
  id: string;
  payee: string;
  amount: number;
  prompt: string;
  options: string[];
  name: string;
};

export type ImportResult = {
  summary: string;
  rows_read: number;
  rows_new: number;
  rows_updated: number;
  range_from: string | null;
  range_to: string | null;
  review: ReviewItem[];
  regulars_refreshed?: boolean;
};

export type CategorySheet = {
  category: string;
  month: string;
  total: number;
  items: { id: string; payee: string; amount: number; day: string; userId: string; name: string; colour: string; ruled: boolean; category: string }[];
};
