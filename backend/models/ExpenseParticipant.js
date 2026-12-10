const mongoose = require('mongoose');

const expenseParticipantSchema = new mongoose.Schema(
  {
    expense: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 0,
      validate: { validator: Number.isSafeInteger, message: 'Share must be integer paise' },
    },
    // what the user typed: exact → paise, percent → %, shares → weight; null for equal
    inputValue: { type: Number, default: null },
  },
  { timestamps: true }
);

expenseParticipantSchema.index({ expense: 1, user: 1 }, { unique: true });
expenseParticipantSchema.index({ group: 1, user: 1 });

module.exports = mongoose.model('ExpenseParticipant', expenseParticipantSchema);
