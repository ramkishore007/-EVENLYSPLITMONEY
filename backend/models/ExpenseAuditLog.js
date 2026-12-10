const mongoose = require('mongoose');

const expenseAuditLogSchema = new mongoose.Schema(
  {
    expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, enum: ['created', 'updated', 'corrected', 'correction_created', 'deleted', 'attachment_added', 'attachment_removed'], required: true },
    // [{ field, from, to }] – human-readable before/after values
    changes: [{ field: String, from: mongoose.Schema.Types.Mixed, to: mongoose.Schema.Types.Mixed, _id: false }],
    reason: { type: String, maxlength: 200 },
    relatedExpense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

expenseAuditLogSchema.index({ expense: 1, createdAt: -1 });

module.exports = mongoose.model('ExpenseAuditLog', expenseAuditLogSchema);
