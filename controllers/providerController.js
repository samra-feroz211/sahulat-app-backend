import Provider from "../models/Provider.js";
import { uploadBuffer } from "../utils/cloudinary.js";
import { notify } from "../utils/notify.js";

export const getMyProfile = async (req, res) => {
  const profile = await Provider.findOne({ user: req.user._id });
  if (!profile) return res.status(404).json({ message: "Provider profile not found" });
  res.json(profile);
};

export const applyAsProvider = async (req, res) => {
  const profile = await Provider.findOne({ user: req.user._id });
  if (!profile) return res.status(404).json({ message: "Provider profile not found" });

  const files = req.files || [];
  if (!files.length) return res.status(400).json({ message: "Upload at least one document" });

  for (const file of files) {
    const result = await uploadBuffer(file.buffer, `sahulat/providers/${req.user._id}`);
    profile.documents.push({
      docType: req.body.docType || "other",
      url: result.secure_url,
      publicId: result.public_id,
    });
  }

  profile.verificationStatus = "pending";
  profile.rejectionReason = undefined;
  await profile.save();
  res.status(201).json(profile);
};

export const listProviders = async (req, res) => {
  const filter = {};
  if (req.query.status) filter.verificationStatus = req.query.status;
  const providers = await Provider.find(filter)
    .populate("user", "name email area")
    .sort({ createdAt: -1 });
  res.json(providers);
};

export const verifyProvider = async (req, res) => {
  const { action, reason } = req.body;
  const provider = await Provider.findById(req.params.id);
  if (!provider) return res.status(404).json({ message: "Provider not found" });

  if (action === "verify") {
    provider.verificationStatus = "verified";
    provider.rejectionReason = undefined;
  } else if (action === "reject") {
    provider.verificationStatus = "rejected";
    provider.rejectionReason = reason || "Documents not valid";
  } else {
    return res.status(400).json({ message: "action must be verify or reject" });
  }

  await provider.save();
  await notify([provider.user], `Your provider application is ${provider.verificationStatus}`);
  res.json(provider);
};
