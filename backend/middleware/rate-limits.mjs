import { rateLimit } from "express-rate-limit";

const createLimiter = (windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: message },
});

export const apiRateLimit = createLimiter(60 * 1000, 120, "Too many requests. Try again shortly.");
export const libraryApiRateLimit = createLimiter(60 * 1000, 60, "Too many library requests. Try again shortly.");
export const libraryDiscoveryRateLimit = createLimiter(60 * 1000, 10, "Too many book discovery requests. Try again shortly.");
export const libraryReservationRateLimit = createLimiter(60 * 60 * 1000, 12, "You have reached the reservation limit. Try again later.");
export const libraryUploadRateLimit = createLimiter(60 * 60 * 1000, 20, "Upload limit reached. Try again later.");
export const studentLoginRateLimit = createLimiter(15 * 60 * 1000, 10, "Too many sign-in attempts. Try again in 15 minutes.");
export const staffLoginRateLimit = createLimiter(15 * 60 * 1000, 10, "Too many sign-in attempts. Try again in 15 minutes.");
export const libraryStaffLoginRateLimit = createLimiter(15 * 60 * 1000, 10, "Too many library sign-in attempts. Try again in 15 minutes.");
export const passwordChangeRateLimit = createLimiter(15 * 60 * 1000, 5, "Too many password-change attempts. Try again in 15 minutes.");
export const libraryPasswordChangeRateLimit = createLimiter(15 * 60 * 1000, 5, "Too many library password-change attempts. Try again in 15 minutes.");
export const studentMessageRateLimit = createLimiter(60 * 60 * 1000, 30, "Message limit reached. Try again later.");
export const staffMessageRateLimit = createLimiter(60 * 60 * 1000, 30, "Message limit reached. Try again later.");
export const studentProfileUpdateRateLimit = createLimiter(60 * 60 * 1000, 20, "Profile update limit reached. Try again later.");
