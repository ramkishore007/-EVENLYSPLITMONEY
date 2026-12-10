export const CATEGORIES = ['Food & Dining', 'Travel & Fuel', 'Shopping', 'Stay', 'Utilities', 'Entertainment', 'Other'];
export const GROUP_TYPES = ['Trip', 'Home', 'Dining', 'Office'];

/** Feature 1 – smart note suggestions */
export const NOTE_SUGGESTIONS: Record<string, string[]> = {
  Food: ['Lunch', 'Dinner', 'Breakfast', 'Snacks'],
  Travel: ['Petrol', 'Cab', 'Bus', 'Train'],
  Shopping: ['Groceries', 'Clothes', 'Household items'],
  Stay: ['Hotel', 'Room rent', 'Accommodation'],
  Utilities: ['Electricity', 'Water', 'Wi-Fi'],
  Entertainment: ['Movies', 'Games', 'Events'],
};

export const CATEGORY_KEY: Record<string, string> = {
  'Food & Dining': 'Food',
  'Travel & Fuel': 'Travel',
  Shopping: 'Shopping',
  Stay: 'Stay',
  Utilities: 'Utilities',
  Entertainment: 'Entertainment',
};

/** Feature 8 – suggestions for the mandatory payment note */
export const PAYMENT_NOTE_SUGGESTIONS = ['Dinner payment', 'Hotel booking settlement', 'Electricity bill', 'Petrol expense', 'Shopping reimbursement', 'Cab share', 'Rent settlement'];

/**
 * Suggestions for what the user typed. Typing a category word ("Food", "trav") shows that
 * category's notes; typing part of a note ("din") shows matching notes. The category chosen in
 * the form is used when the field is empty. Custom text is always allowed.
 */
export function noteSuggestions(text: string, category?: string, extra: string[] = []): string[] {
  const q = (text || '').trim().toLowerCase();
  const out: string[] = [];
  const push = (s: string) => { if (!out.includes(s) && s.toLowerCase() !== q) out.push(s); };
  if (!q) {
    const key = category ? CATEGORY_KEY[category] : undefined;
    (key ? NOTE_SUGGESTIONS[key] : []).forEach(push);
    extra.forEach(push);
    return out.slice(0, 8);
  }
  Object.entries(NOTE_SUGGESTIONS).forEach(([key, list]) => {
    const k = key.toLowerCase();
    if (k.startsWith(q) || q.startsWith(k)) list.forEach(push);
  });
  [...Object.values(NOTE_SUGGESTIONS).flat(), ...extra].forEach((s) => {
    if (q.length >= 2 && s.toLowerCase().includes(q)) push(s);
  });
  return out.slice(0, 8);
}

export type Tone = 'pending' | 'success' | 'error' | 'neutral';
export const PAYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pending', tone: 'pending' },
  initiated: { label: 'Payment initiated', tone: 'pending' },
  awaiting_confirmation: { label: 'Awaiting confirmation', tone: 'pending' },
  confirmed: { label: 'Confirmed ✓', tone: 'success' },
  disputed: { label: 'Disputed', tone: 'error' },
  resolved: { label: 'Resolved', tone: 'neutral' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

export const REMINDER_FREQUENCIES = [
  { value: 'every_2_days', label: 'Every 2 days' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'once', label: 'Send once' },
];
