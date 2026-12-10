/**
 * Razorpay Checkout (UPI, cards, net banking, wallets). Works in browsers and inside the
 * Capacitor WebView. The success callback only carries a signature – the API verifies it with the
 * secret key and re-checks the payment with Razorpay before anything is marked as paid.
 */
export interface CheckoutOptions {
  key: string;
  orderId: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name?: string; contact?: string; email?: string };
  notes?: Record<string, string>;
}
export interface CheckoutSuccess { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }

type RazorpayCtor = new (opts: Record<string, unknown>) => { open: () => void; on: (ev: string, cb: (r: { error?: { description?: string } }) => void) => void };
declare global { interface Window { Razorpay?: RazorpayCtor } }

const SRC = 'https://checkout.razorpay.com/v1/checkout.js';
function loadCheckout(): Promise<RazorpayCtor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error('Payment page failed to load')));
    s.onerror = () => reject(new Error('Could not reach Razorpay. Check your internet connection.'));
    document.head.appendChild(s);
  });
}

/**
 * Open Checkout. Resolves with the signed result when the user pays; rejects with
 * { cancelled: true } when they close it, or an Error with the bank's reason when it fails.
 */
export async function openCheckout(o: CheckoutOptions, themeColor: string): Promise<CheckoutSuccess> {
  const Razorpay = await loadCheckout();
  return new Promise((resolve, reject) => {
    const rz = new Razorpay({
      key: o.key,
      order_id: o.orderId,
      amount: o.amount,
      currency: o.currency,
      name: o.name,
      description: o.description,
      prefill: o.prefill,
      notes: o.notes,
      theme: { color: themeColor },
      retry: { enabled: true, max_count: 3 },
      handler: (resp: CheckoutSuccess) => resolve(resp),
      modal: { ondismiss: () => reject(Object.assign(new Error('Payment cancelled'), { cancelled: true })), confirm_close: true },
    });
    rz.on('payment.failed', (r) => reject(new Error(r.error?.description || 'Payment failed')));
    rz.open();
  });
}
