import { rateLimit } from "express-rate-limit";
import { MySqlRateLimitStore } from "../mysql-rate-limit-store.mjs";

const createLimiter = (windowMs, limit, message, store) => rateLimit({
  windowMs,
  limit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: message },
  passOnStoreError: false,
  ...(store ? { store } : {}),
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
export const feedbackRateLimit = createLimiter(60 * 60 * 1000, 10, "You have sent several ratings. Try again later.");
export const visitRateLimit = createLimiter(60 * 1000, 600, "Too many requests.");

export function createSharedLoginRateLimits(pool) {
  const loginWindowMs = 15 * 60 * 1000;
  const loginLimit = 10;
  return {
    student: createLimiter(loginWindowMs, loginLimit, "Too many sign-in attempts. Try again in 15 minutes.", new MySqlRateLimitStore(pool, "login:student")),
    staff: createLimiter(loginWindowMs, loginLimit, "Too many sign-in attempts. Try again in 15 minutes.", new MySqlRateLimitStore(pool, "login:staff")),
    staffMfa: createLimiter(loginWindowMs, loginLimit, "Too many verification attempts. Try again in 15 minutes.", new MySqlRateLimitStore(pool, "login:staff-mfa")),
    library: createLimiter(loginWindowMs, loginLimit, "Too many library sign-in attempts. Try again in 15 minutes.", new MySqlRateLimitStore(pool, "login:library-staff")),
  };
}
