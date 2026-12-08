import Wallet, { Transaction } from "../models/Wallet.js";
import Booking from "../models/Booking.js";

// Simulated wallet. Every money-moving request needs an Idempotency-Key header.
const getKey = (req, res) => {
  const key = req.headers["idempotency-key"];
  if (!key) res.status(400).json({ message: "Idempotency-Key header is required" });
  return key;
};

const isDuplicateKey = (err) => err && err.code === 11000;

export const getWallet = async (req, res) => {
  const wallet = await Wallet.findOneAndUpdate(
    { user: req.user._id },
    { $setOnInsert: { balance: 0 } },
    { upsert: true, new: true }
  );
  res.json(wallet);
};

export const topUp = async (req, res) => {
  const key = getKey(req, res);
  if (!key) return;

  const amount = Number(req.body.amount);
  if (!(amount > 0)) return res.status(400).json({ message: "amount must be greater than 0" });

  const existing = await Transaction.findOne({ user: req.user._id, idempotencyKey: key });
  if (existing) return res.json({ replayed: true, transaction: existing });

  let tx;
  try {
    tx = await Transaction.create({ user: req.user._id, type: "topup", amount, idempotencyKey: key });
  } catch (err) {
    if (isDuplicateKey(err)) {
      const dup = await Transaction.findOne({ user: req.user._id, idempotencyKey: key });
      return res.json({ replayed: true, transaction: dup });
    }
    throw err;
  }

  const wallet = await Wallet.findOneAndUpdate(
    { user: req.user._id },
    { $inc: { balance: amount } },
    { upsert: true, new: true }
  );
  res.status(201).json({ transaction: tx, balance: wallet.balance });
};

export const payBooking = async (req, res) => {
  const key = getKey(req, res);
  if (!key) return;

  const booking = await Booking.findById(req.params.bookingId);
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (!booking.customer.equals(req.user._id)) return res.status(403).json({ message: "Forbidden" });

  // Retry with the same key returns the original result, no second charge
  const existing = await Transaction.findOne({ user: req.user._id, idempotencyKey: key });
  if (existing) {
    if (existing.booking && existing.booking.equals(booking._id)) {
      return res.json({ replayed: true, transaction: existing });
    }
    return res.status(409).json({ message: "This Idempotency-Key was used for another request" });
  }

  if (booking.status === "Cancelled") return res.status(400).json({ message: "Booking is cancelled" });
  if (booking.paid) return res.status(409).json({ message: "Booking already paid" });

  let tx;
  try {
    tx = await Transaction.create({
      user: req.user._id,
      type: "payment",
      amount: booking.amount,
      booking: booking._id,
      idempotencyKey: key,
    });
  } catch (err) {
    if (isDuplicateKey(err)) {
      const dup = await Transaction.findOne({ user: req.user._id, idempotencyKey: key });
      return res.json({ replayed: true, transaction: dup });
    }
    throw err;
  }

  // Debit only if balance is enough (atomic check in the same query)
  const debited = await Wallet.findOneAndUpdate(
    { user: req.user._id, balance: { $gte: booking.amount } },
    { $inc: { balance: -booking.amount } },
    { new: true }
  );
  if (!debited) {
    await Transaction.deleteOne({ _id: tx._id });
    return res.status(402).json({ message: "Insufficient wallet balance" });
  }

  const marked = await Booking.updateOne({ _id: booking._id, paid: false }, { $set: { paid: true } });
  if (!marked.modifiedCount) {
    // Someone paid in parallel: refund and remove the transaction
    await Wallet.updateOne({ user: req.user._id }, { $inc: { balance: booking.amount } });
    await Transaction.deleteOne({ _id: tx._id });
    return res.status(409).json({ message: "Booking already paid" });
  }

  res.status(201).json({ transaction: tx, balance: debited.balance });
};
