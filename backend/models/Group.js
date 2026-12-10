const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    type: { type: String, enum: ['Trip', 'Home', 'Dining', 'Office', 'Other'], default: 'Trip' },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    inviteCode: { type: String, required: true, unique: true, uppercase: true },
    coverImageUrl: { type: String },
    currency: { type: String, default: 'INR' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Group', groupSchema);
