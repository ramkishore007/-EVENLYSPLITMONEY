const mongoose = require('mongoose');

/**
 * Back-office accounts (separate from app users, who sign in with their phone).
 * Passwords are bcrypt-hashed (cost 12); repeated failures lock the account temporarily.
 */
const adminSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['superadmin', 'admin', 'support'], default: 'support' },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    tokenVersion: { type: Number, default: 0 },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date },
    lastLoginAt: { type: Date },
    lastLoginIp: { type: String },
    passwordChangedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
  },
  { timestamps: true }
);

adminSchema.methods.toSafe = function toSafe() {
  return { id: String(this._id), email: this.email, name: this.name, role: this.role, status: this.status, lastLoginAt: this.lastLoginAt || null, createdAt: this.createdAt };
};

module.exports = mongoose.model('Admin', adminSchema);
