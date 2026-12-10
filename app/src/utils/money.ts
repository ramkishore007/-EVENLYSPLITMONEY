/** All amounts from the API are integer paise. These helpers never use float maths for money. */

export function parseScaled(value: string | number, scale = 2): number {
  if (value === null || value === undefined || value === '') throw new Error('Value is required');
  const s = typeof value === 'number' ? value.toFixed(scale) : String(value).trim().replace(/,/g, '');
  const re = new RegExp(`^\\d+(\\.\\d{1,${scale}})?$`);
  if (!re.test(s)) throw new Error(`Invalid amount (max ${scale} decimals)`);
  const [i, f = ''] = s.split('.');
  return Number(i) * 10 ** scale + Number((f + '0'.repeat(scale)).slice(0, scale) || 0);
}

export const toPaise = (rupees: string | number): number => parseScaled(rupees, 2);

export function tryPaise(rupees: string | number | undefined | null): number | null {
  if (rupees === undefined || rupees === null) return null;
  try {
    return toPaise(rupees);
  } catch {
    return null;
  }
}

/** 160000 → "₹1,600"  (decimals only when non-zero, unless forced) */
export function inr(paise: number, { decimals = 'auto', sign = false }: { decimals?: 'auto' | boolean; sign?: boolean } = {}): string {
  const neg = paise < 0;
  const abs = Math.abs(paise || 0);
  const rupees = Math.floor(abs / 100).toLocaleString('en-IN');
  const p = abs % 100;
  const showDec = decimals === true || (decimals === 'auto' && p !== 0);
  const s = `₹${rupees}${showDec ? `.${String(p).padStart(2, '0')}` : ''}`;
  if (neg) return `-${s}`;
  return sign && paise > 0 ? `+${s}` : s;
}

/** 160000 → "1600.00" (for form fields) */
export function paiseToInput(paise: number): string {
  return `${Math.floor(paise / 100)}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;
}
