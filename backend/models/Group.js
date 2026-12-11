const mongoose = require('mongoose');

const groupSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    type: { type: String, enum: ['Trip', 'Home', 'Dining', 'Office', 'Other'], default: 'Trip' },
    host: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    inviteCode: { type: String, required: true, unique: true, uppercase: true },
    coverImageUrl: { type: String }, // legacy / seed URL
    // Group photo (DP, shown as a circle) and cover banner are two separate images,
    // stored under uploads/groups/ with random names and served publicly like avatars.
    photoPath: { type: String },
    coverPath: { type: String },
    // Built-in illustrated cover chosen by the host (used when no cover photo is uploaded)
    coverPreset: { type: String, enum: ['Trip', 'Home', 'Dining', 'Office', 'Other'] },
    currency: { type: String, default: 'INR' },
    archived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

groupSchema.virtual('photoUrl').get(function photoUrl() {
  return this.photoPath ? `/uploads/${this.photoPath}` : null;
});
groupSchema.virtual('coverUrl').get(function coverUrl() {
  if (this.coverPath) return `/uploads/${this.coverPath}`;
  return this.coverImageUrl || null;
});

/** Works for lean objects too */
groupSchema.statics.imageUrls = function imageUrls(g) {
  return {
    photoUrl: g.photoPath ? `/uploads/${g.photoPath}` : null,
    coverUrl: g.coverPath ? `/uploads/${g.coverPath}` : g.coverImageUrl || null,
    coverPreset: g.coverPath || g.coverImageUrl ? null : g.coverPreset || null,
  };
};

module.exports = mongoose.model('Group', groupSchema);
