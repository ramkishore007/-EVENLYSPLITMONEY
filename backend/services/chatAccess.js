const { GroupMember } = require('../models');

/** Group chats: any active member of the group. Direct chats: only the two participants. */
async function canAccessChat(chat, userId) {
  if (!chat) return false;
  if (chat.type === 'group') {
    return !!(await GroupMember.exists({ group: chat.group, user: userId, status: 'active' }));
  }
  return (chat.members || []).some((m) => String(m) === String(userId));
}

module.exports = { canAccessChat };
