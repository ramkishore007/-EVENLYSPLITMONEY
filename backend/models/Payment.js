const mongoose = require('mongoose');

/**
 * Payment lifecycle
 *   initiated              – payer opened a UPI intent / QR (money may not have moved)
 *   awaiting_confirmation  – payer submitted a UTR (or marked a cash payment) → receiver must confirm
 *   confirmed              – receiver confirmed receipt → counts towards balances
 *   disputed               – receiver says it did not arrive / wrong amount → does NOT count
 *   resolved               – dispute closed with an agreed amount → counts (resolvedAmountPaise)
 *   cancelled              – payer withdrew an initiated / awaiting payment
 *
 * "Pending" (nothing paid yet) is a derived state of a balance, not a Payment document.
 */
const STATUSES = ['initiated', 'awaiting_confirmation', 'confirmed', 'disputed', 'resolved', 'cancelled', 'failed'];

const historySchema = new mongoose.Schema(
  {
    status: { type: String, enum: STATUSES },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    note: { type: String, maxlength: 300 },
  },
  { _id: false }
);

const paymentSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: { validator: Number.isSafeInteger, message: 'Amount must be integer paise' },
    },
    resolvedAmountPaise: { type: Number, validate: { validator: (v) => v == null || Number.isSafeInteger(v) } },
    // upi      → payer used their own UPI app; the receiver confirms receipt
    // cash     → paid outside the app; the receiver confirms receipt
    // razorpay → collected through Razorpay Checkout; confirmed automatically after signature + API verification
    method: { type: String, enum: ['upi', 'cash', 'razorpay'], default: 'upi' },
    razorpayOrderId: { type: String },
    razorpayPaymentId: { type: String },
    gatewayMethod: { type: String }, // upi / card / netbanking / wallet (from Razorpay)
    gatewayFeePaise: { type: Number },
    failureReason: { type: String, maxlength: 300 },
    // Money collected by Razorpay sits in the EVENLY merchant account until it reaches the receiver:
    //   routed   → transferred automatically to the receiver's linked account (Razorpay Route)
    //   pending  → an admin must pay it out (Admin → Payouts)
    //   paid_out → admin recorded the payout
    payoutStatus: { type: String, enum: ['not_applicable', 'pending', 'routed', 'paid_out'], default: 'not_applicable' },
    payoutReference: { type: String, maxlength: 100 },
    paidOutAt: { type: Date },
    paidOutBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    note: { type: String, required: [true, 'Payment notes are required'], trim: true, minlength: 2, maxlength: 200 },
    utr: { type: String, trim: true }, // 12-digit UPI reference number
    upiIdUsed: { type: String },
    status: { type: String, enum: STATUSES, default: 'initiated' },
    disputeReason: { type: String, maxlength: 300 },
    initiatedAt: { type: Date, default: Date.now },
    submittedAt: { type: Date },
    confirmedAt: { type: Date },
    disputedAt: { type: Date },
    resolvedAt: { type: Date },
    history: [historySchema],
  },
  { timestamps: true }
);

paymentSchema.index({ group: 1, status: 1 });
paymentSchema.index({ from: 1, status: 1 });
paymentSchema.index({ to: 1, status: 1 });
// A UPI reference number can only ever be used once → prevents duplicate submissions
paymentSchema.index({ razorpayOrderId: 1 }, { unique: true, partialFilterExpression: { razorpayOrderId: { $type: 'string' } } });
paymentSchema.index({ razorpayPaymentId: 1 }, { unique: true, partialFilterExpression: { razorpayPaymentId: { $type: 'string' } } });
paymentSchema.index({ payoutStatus: 1, confirmedAt: -1 });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ utr: 1 }, { unique: true, partialFilterExpression: { utr: { $type: 'string' } } });

paymentSchema.statics.STATUSES = STATUSES;

module.exports = mongoose.model('Payment', paymentSchema);
