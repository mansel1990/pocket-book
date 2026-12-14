export const theme = {
  light: {
    background: '#EEF4F1',
    surface: '#FFFFFF',
    raised: '#E3EDE8',
    line: '#CFDDD7',
    ink: '#0F2326',
    muted: '#587074',
    accent: '#1E8F74',
    onAccent: '#FFFFFF',
    tint: '#CFE6DE',
    coral: '#C24A38',
    member1: '#4A63D6',
    member2: '#D9783A',
    member3: '#8E6BC8',
  },
  dark: {
    background: '#0B1517',
    surface: '#15262A',
    raised: '#1C3236',
    line: '#26403F',
    ink: '#EAF3EF',
    muted: '#93ABA6',
    accent: '#5ED3B0',
    onAccent: '#062A22',
    tint: '#24423C',
    coral: '#FF8A7A',
    member1: '#7690F2',
    member2: '#D97E45',
    member3: '#9F86DB',
  },
} as const;

export const brand = {
  name: 'Pocketbook',
  short: 'Pocketbook',
  packageName: 'com.sanjay.pocketbook',
} as const;

/** Member colours in join order: periwinkle, apricot, plum. */
export const memberColours = ['member1', 'member2', 'member3'] as const;
