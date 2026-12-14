export const CATEGORIES = [
  'Rent',
  'Bills',
  'Groceries',
  'Food & dining',
  'Shopping',
  'Travel',
  'Health & pet',
  'Fuel',
  'Cricket',
  'Work & AI',
  'Entertainment',
  'Family help',
  'Child studies',
  'One-time / yearly',
  'Uncategorised',
] as const;

export type Category = (typeof CATEGORIES)[number];

export const GROUPS: { name: string; categories: Category[] }[] = [
  { name: 'Home & bills', categories: ['Rent', 'Bills', 'One-time / yearly'] },
  { name: 'Food', categories: ['Groceries', 'Food & dining'] },
  { name: 'Lifestyle', categories: ['Shopping', 'Entertainment', 'Travel', 'Cricket', 'Fuel', 'Work & AI'] },
  { name: 'Family & care', categories: ['Family help', 'Health & pet', 'Child studies'] },
  { name: 'Not sorted', categories: ['Uncategorised'] },
];

export const DELIVERY_APPS = ['Swiggy', 'Blinkit', 'Zomato', 'Licious', 'Instamart', 'Zepto'] as const;

/** Meals first in the check would steal Instamart, so the longer names win. */
const DELIVERY_MATCH: { name: (typeof DELIVERY_APPS)[number]; needle: string; meals: boolean }[] = [
  { name: 'Instamart', needle: 'INSTAMART', meals: false },
  { name: 'Blinkit', needle: 'BLINKIT', meals: false },
  { name: 'Zepto', needle: 'ZEPTO', meals: false },
  { name: 'Licious', needle: 'LICIOUS', meals: false },
  { name: 'Zomato', needle: 'ZOMATO', meals: true },
  { name: 'Swiggy', needle: 'SWIGGY', meals: true },
];

export function deliveryApp(payeeNorm: string): { name: string; meals: boolean } | null {
  const found = DELIVERY_MATCH.find((app) => payeeNorm.includes(app.needle));
  return found ? { name: found.name, meals: found.meals } : null;
}

export const WEEKEND_CATEGORIES = ['Food & dining', 'Groceries', 'Shopping', 'Entertainment', 'Travel'] as const;

export function isBigOneOff(amount: number, category: string, regular: boolean): boolean {
  return amount >= 15000 && category !== 'Rent' && category !== 'Family help' && !regular;
}
