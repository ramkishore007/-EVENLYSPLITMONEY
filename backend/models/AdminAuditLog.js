const mongoose = require('mongoose');

/** Every admin action that changes data (and every admin sign-in) is recorded here. Append-only. */
const adminAuditLogSchema = new mongoose.Schema(
  {
    admin: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
    adminEmail: { type: String },
    action: { type: String, required: true }, // e.g. user.suspend, payout.mark_paid, admin.create, auth.login_failed
    targetType: { type: String, enum: ['user', 'group', 'payment', 'admin', 'system'], default: 'system' },
    targetId: { type: String },
    details: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

adminAuditLogSchema.index({ createdAt: -1 });
adminAuditLogSchema.index({ admin: 1, createdAt: -1 });
adminAuditLogSchema.index({ targetType: 1, targetId: 1 });

module.exports = mongoose.model('AdminAuditLog', adminAuditLogSchema);
