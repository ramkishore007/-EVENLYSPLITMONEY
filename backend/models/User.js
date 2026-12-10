const mongoose = require('mongoose');
const { randomCode } = require('../utils/ids');

const userSchema = new mongoose.Schema(
  {
    // Unique, human-readable user ID shown in the app and admin dashboard (e.g. EVN-7K3P9QXA)
    userCode: { type: String, uppercase: true, trim: true },
    name: { type: String, trim: true, maxlength: 60, default: '' },
    phone: { type: String, trim: true }, // E.164, e.g. +919876543210
    email: { type: String, trim: true, lowercase: true },
    firebaseUid: { type: String },
    googleId: { type: String },
    appleId: { type: String },
    upiId: { type: String, trim: true, maxlength: 320 },
    avatarPath: { type: String }, // relative to /uploads (public avatars only)
    // invited   → added to a group by phone, has never signed in
    // active    → has signed in
    // suspended → blocked by an admin (cannot sign in; existing sessions are revoked)
    // deleted   → account deleted & anonymised
    status: { type: String, enum: ['invited', 'active', 'suspended', 'deleted'], default: 'active', index: true },
    suspendedAt: { type: Date },
    suspendedReason: { type: String, maxlength: 300 },
    suspendedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    // Registration details (first successful sign-in)
    registration: {
      method: { type: String, enum: ['firebase_phone', 'server_otp', 'google', 'apple', 'invite'] },
      platform: { type: String, enum: ['web', 'android', 'ios', 'unknown'] },
      ip: { type: String },
      userAgent: { type: String, maxlength: 300 },
      at: { type: Date },
    },
    loginCount: { type: Number, default: 0 },
    lastLoginPlatform: { type: String },
    // Razorpay Route linked account (only needed when RAZORPAY_ROUTE_ENABLED=true)
    razorpayAccountId: { type: String, trim: true },
    onboardingCompleted: { type: Boolean, default: false },
    // Interactive help tour (coach marks on the Home screen) – completed or skipped
    tourCompleted: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    lastLoginAt: { type: Date },
    deletedAt: { type: Date },
  },
  { timestamps: true }
);

userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });
userSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { email: { $type: 'string' } } });
userSchema.index({ userCode: 1 }, { unique: true, partialFilterExpression: { userCode: { $type: 'string' } } });
userSchema.index({ firebaseUid: 1 }, { unique: true, partialFilterExpression: { firebaseUid: { $type: 'string' } } });
userSchema.index({ createdAt: -1 });
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });
userSchema.index({ appleId: 1 }, { unique: true, partialFilterExpression: { appleId: { $type: 'string' } } });

// Every user gets a unique userCode (retried on the astronomically rare collision by the caller's unique index)
userSchema.pre('validate', function assignCode(next) {
  if (!this.userCode) this.userCode = randomCode('EVN');
  next();
});

userSchema.virtual('avatarUrl').get(function avatarUrl() {
  return this.avatarPath ? `/uploads/${this.avatarPath}` : null;
});

/** Shape that is safe to send to the user themself */
userSchema.methods.toSelf = function toSelf() {
  return {
    id: String(this._id),
    userCode: this.userCode,
    name: this.name,
    phone: this.phone || null,
    email: this.email || null,
    upiId: this.upiId || '',
    avatarUrl: this.avatarUrl,
    onboardingCompleted: this.onboardingCompleted,
    tourCompleted: this.tourCompleted,
    createdAt: this.createdAt,
  };
};

/** Minimal shape that other members may see */
userSchema.statics.toPublic = function toPublic(u) {
  if (!u) return null;
  return {
    id: String(u._id),
    name: u.name || (u.phone ? `+91 ${u.phone.slice(-10, -5)} ${u.phone.slice(-5)}` : 'Member'),
    avatarUrl: u.avatarPath ? `/uploads/${u.avatarPath}` : null,
    status: u.status,
  };
};

module.exports = mongoose.model('User', userSchema);
