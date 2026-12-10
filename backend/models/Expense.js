const mongoose = require('mongoose');

const int = { validator: Number.isSafeInteger, message: '{PATH} must be an integer number of paise' };

const attachmentSchema = new mongoose.Schema(
  {
    originalName: { type: String, maxlength: 200 },
    storedName: { type: String, required: true }, // file name inside uploads/receipts (never served statically)
    mimeType: { type: String, enum: ['image/jpeg', 'image/png', 'application/pdf'], required: true },
    size: { type: Number, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const expenseSchema = new mongoose.Schema(
  {
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group', required: true },
    title: { type: String, required: true, trim: true, maxlength: 80 },
    amountPaise: { type: Number, required: true, min: 1, validate: int },
    paidBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: Date, required: true },
    category: { type: String, required: true, maxlength: 40 },
    notes: { type: String, required: true, trim: true, maxlength: 200 },
    splitMode: { type: String, enum: ['equal', 'exact', 'percent', 'shares'], required: true },
    isPrivate: { type: Boolean, default: false },
    // Denormalised list of participant ids – used for fast privacy filtering in queries
    participantIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    attachments: [attachmentSchema],
    status: { type: String, enum: ['active', 'corrected', 'deleted'], default: 'active' },
    correctionOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense' },
    correctedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense' },
    deletedAt: { type: Date },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    deleteReason: { type: String, maxlength: 200 },
    source: { type: String, enum: ['manual', 'ocr'], default: 'manual' },
  },
  { timestamps: true }
);

expenseSchema.index({ group: 1, status: 1, date: -1 });
expenseSchema.index({ participantIds: 1, status: 1 });
expenseSchema.index({ paidBy: 1 });

module.exports = mongoose.model('Expense', expenseSchema);
