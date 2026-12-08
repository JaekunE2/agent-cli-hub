'use strict';

module.exports = function assignChatGroup(hub, chat) {
  if (!chat.group) return chat;
  const data = hub.loadSessionGroups?.();
  if (data?.groups.some(group => group.id === chat.group)) {
    data.assignments['sid:' + chat.id] = chat.group;
    hub.saveSessionGroups(data);
  }
  return chat;
};
