/**
 * Device address book access for WhatsApp-style group creation.
 *  - Android / iOS: @capacitor-community/contacts (asks for permission once, reads names + numbers)
 *  - Chrome on Android (web): the Contact Picker API – the user picks contacts in a system sheet
 *  - Desktop browsers: not available → the UI falls back to typing a number
 * Contacts never leave the device except the phone numbers sent to /users/lookup to see who is on EVENLY.
 */
import { isNative } from './platform';
import { normalizeIndianPhone } from '../utils/phone';

export interface DeviceContact { key: string; name: string; phone: string } // phone is E.164 (+91…)

type ContactsManager = { select: (props: string[], opts: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> };
const webPicker = (): ContactsManager | null => {
  const nav = navigator as Navigator & { contacts?: ContactsManager };
  return 'contacts' in navigator && nav.contacts && typeof nav.contacts.select === 'function' ? nav.contacts : null;
};

/** 'list' → we can show the whole address book; 'picker' → the OS picker; 'none' → manual entry only */
export function contactsMode(): 'list' | 'picker' | 'none' {
  if (isNative) return 'list';
  return webPicker() ? 'picker' : 'none';
}

function dedupe(list: { name: string; phones: (string | null | undefined)[] }[]): DeviceContact[] {
  const seen = new Set<string>();
  const out: DeviceContact[] = [];
  list.forEach((c) => {
    c.phones.forEach((raw) => {
      const phone = normalizeIndianPhone(raw);
      if (!phone || seen.has(phone)) return;
      seen.add(phone);
      out.push({ key: phone, name: (c.name || '').trim() || phone, phone });
    });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export class ContactsPermissionError extends Error {}

/** Native: whole address book (after permission). Web: contacts the user picks in the system picker. */
export async function readContacts(): Promise<DeviceContact[]> {
  if (isNative) {
    const { Contacts } = await import('@capacitor-community/contacts');
    const perm = await Contacts.requestPermissions();
    if (perm.contacts !== 'granted' && perm.contacts !== 'limited') {
      throw new ContactsPermissionError('Allow EVENLY to access your contacts in Settings to add friends from your phone book.');
    }
    const { contacts } = await Contacts.getContacts({ projection: { name: true, phones: true } });
    return dedupe(contacts.map((c) => ({ name: c.name?.display || [c.name?.given, c.name?.family].filter(Boolean).join(' '), phones: (c.phones || []).map((p) => p.number) })));
  }
  const picker = webPicker();
  if (!picker) return [];
  const picked = await picker.select(['name', 'tel'], { multiple: true });
  return dedupe(picked.map((c) => ({ name: (c.name || [])[0] || '', phones: c.tel || [] })));
}
