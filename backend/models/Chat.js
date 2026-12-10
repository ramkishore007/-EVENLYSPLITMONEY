const mongoose = require('mongoose');

const chatSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['group', 'direct'], required: true },
    group: { type: mongoose.Schema.Types.ObjectId, ref: 'Group' }, // for type=group
    // for type=direct: exactly two users, sorted, plus a stable key for uniqueness
    members: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    directKey: { type: String },
    lastMessageAt: { type: Date },
    lastMessagePreview: { type: String, maxlength: 120 },
  },
  { timestamps: true }
);

chatSchema.index({ group: 1 }, { unique: true, partialFilterExpression: { type: 'group' } });
chatSchema.index({ directKey: 1 }, { unique: true, partialFilterExpression: { type: 'direct' } });
chatSchema.index({ members: 1 });

module.exports = mongoose.model('Chat', chatSchema);
