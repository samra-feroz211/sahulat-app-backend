import Notification from "../models/Notification.js";

export function notify(userIds, message, bookingId = null) {
  const docs = userIds
    .filter(Boolean)
    .map((user) => ({ user, message, booking: bookingId }));
  return docs.length ? Notification.insertMany(docs) : [];
}
