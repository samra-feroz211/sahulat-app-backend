import Booking from "../models/Booking.js";

// Revenue is simulated: it sums wallet payments that were marked paid
export const dashboard = async (req, res) => {
  const [byStatus, byCategory, byArea, revenue] = await Promise.all([
    Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }]),
    Booking.aggregate([{ $group: { _id: "$area", count: { $sum: 1 } } }]),
    Booking.aggregate([
      { $match: { paid: true } },
      { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
    ]),
  ]);

  res.json({
    bookingsByStatus: byStatus,
    bookingsByCategory: byCategory,
    bookingsByArea: byArea,
    revenue: revenue[0] || { total: 0, count: 0 },
  });
};
