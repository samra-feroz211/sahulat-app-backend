import Booking from "../models/Booking.js";
import Provider from "../models/Provider.js";
import { Transaction } from "../models/Wallet.js";
import { notify } from "../utils/notify.js";
import { TRANSITIONS, PROVIDER_STATUSES } from "../utils/bookingRules.js";
import { STATUSES } from "../models/Booking.js";

const canView = (booking, user) =>
  user.role === "admin" ||
  booking.customer.equals(user._id) ||
  (booking.provider && booking.provider.equals(user._id));

async function nextTrackingNumber() {
  const count = await Booking.countDocuments();
  return `SH-2026-${String(count + 1).padStart(4, "0")}`;
}

export const createBooking = async (req, res) => {
  const { category, area, address, scheduledAt, amount } = req.body;
  if (!category || !area || amount === undefined) {
    return res.status(400).json({ message: "category, area and amount are required" });
  }

  const trackingNumber = await nextTrackingNumber();
    const booking = await Booking.create({
    bookingId: trackingNumber,
    trackingNumber: trackingNumber,
    customer: req.user._id,
    category,
    area,
    address,
    scheduledAt,
    amount,
    status: "Requested",
    statusHistory: [
      { status: "Requested", changedBy: req.user._id, role: "customer", note: "Booking created" },
    ],
  });

  // New-job alert for verified providers in this category and area
  const providers = await Provider.find({
    category,
    areas: area,
    verificationStatus: "verified",
  }).select("user");
  await notify(
    providers.map((p) => p.user),
    `New ${category} job in ${area}: ${booking.trackingNumber}`,
    booking._id
  );

  res.status(201).json(booking);
};

export const listBookings = async (req, res) => {
  const filter = {};
  if (req.user.role === "customer") {
    filter.customer = req.user._id;
  } else if (req.user.role === "provider") {
    filter.provider = req.user._id;
  } else {
    const { status, category, area } = req.query;
    if (status) filter.status = status;
    if (category) filter.category = category;
    if (area) filter.area = area;
  }
  const bookings = await Booking.find(filter).sort({ createdAt: -1 });
  res.json(bookings);
};

export const availableBookings = async (req, res) => {
  const profile = await Provider.findOne({ user: req.user._id, verificationStatus: "verified" });
  if (!profile) return res.status(403).json({ message: "Provider is not verified" });

  const bookings = await Booking.find({
    status: "Requested",
    provider: null,
    category: profile.category,
    area: { $in: profile.areas },
  }).sort({ createdAt: -1 });
  res.json(bookings);
};

export const getBooking = async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (!canView(booking, req.user)) return res.status(403).json({ message: "Forbidden" });
  res.json(booking);
};

export const updateStatus = async (req, res) => {
  const { status: next, note } = req.body;
  if (!STATUSES.includes(next)) return res.status(400).json({ message: "Invalid status" });

  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ message: "Booking not found" });

  const { role } = req.user;
  const isCustomer = role === "customer" && booking.customer.equals(req.user._id);
  const isAssigned = role === "provider" && !!booking.provider && booking.provider.equals(req.user._id);
  const isAdmin = role === "admin";

  // Verified provider in the right category/area can take an open request
  let openAccept = false;
  if (role === "provider" && !booking.provider && booking.status === "Requested" && next === "Accepted") {
    const eligible = await Provider.findOne({
      user: req.user._id,
      verificationStatus: "verified",
      category: booking.category,
      areas: booking.area,
    });
    if (!eligible) return res.status(403).json({ message: "Not eligible to accept this booking" });
    openAccept = true;
  }

  if (!(isCustomer || isAssigned || isAdmin || openAccept)) {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (isCustomer && next !== "Cancelled") {
    return res.status(403).json({ message: "Customers can only cancel a booking" });
  }
  if (isAssigned && !PROVIDER_STATUSES.includes(next)) {
    return res.status(403).json({ message: "Providers cannot set this status" });
  }
  if (!TRANSITIONS[booking.status].includes(next)) {
    return res.status(400).json({ message: `Cannot move from ${booking.status} to ${next}` });
  }

  // Conditional update: fails if someone else changed the booking meanwhile
  const filter = { _id: booking._id, status: booking.status };
  const set = { status: next };
  if (openAccept) {
    filter.provider = null;
    set.provider = req.user._id;
  }

  const result = await Booking.updateOne(filter, {
    $set: set,
    $push: {
      statusHistory: { status: next, changedBy: req.user._id, role, note, at: new Date() },
    },
  });
  if (!result.modifiedCount) {
    return res.status(409).json({ message: "Booking was changed, please refresh" });
  }

  const updated = await Booking.findById(booking._id);
  await notify(
    [updated.customer, updated.provider],
    `${updated.trackingNumber} is now ${next}`,
    updated._id
  );
  res.json(updated);
};

export const getReceipt = async (req, res) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (!canView(booking, req.user)) return res.status(403).json({ message: "Forbidden" });

  const payment = await Transaction.findOne({ booking: booking._id, type: "payment" }).select(
    "amount createdAt"
  );
  res.json({
    trackingNumber: booking.trackingNumber,
    category: booking.category,
    area: booking.area,
    status: booking.status,
    amount: booking.amount,
    paid: booking.paid,
    paidAt: payment ? payment.createdAt : null,
    statusHistory: booking.statusHistory,
  });
};
