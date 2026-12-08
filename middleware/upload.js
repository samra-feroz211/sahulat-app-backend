import multer from "multer";

const ALLOWED = ["application/pdf", "image/jpeg", "image/png"];

// Vercel limits request bodies to ~4.5MB, so keep each file under 4MB
export const documentUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => {
    if (ALLOWED.includes(file.mimetype)) cb(null, true);
    else cb(new Error("Only PDF, JPG or PNG files are allowed"));
  },
}).array("documents", 5);
