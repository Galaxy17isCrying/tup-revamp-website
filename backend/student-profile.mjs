import express from "express";
import { studentProfileUpdateRateLimit } from "./middleware/rate-limits.mjs";

const EMPTY_SECTION = JSON.stringify({});
const SECTIONS = {
  personal: { column: "personal_information", fields: {
    campus: 80, department: 120, firstChoice: 160, learnerReferenceNumber: 32, birthPlace: 120,
    citizenship: 80, religion: 80, cellphoneNumber: 32, landlineNumber: 32, telefax: 32,
    financialSupport: 120, sponsors: 255, indigenousPeople: 24, personWithDisabilities: 24, listahan: 24,
    gender: 32, age: 3, heightCm: 8, weightLbs: 8, civilStatus: 32, emailAddress: 254,
    addressUnit: 120, barangay: 120, zipCode: 12, congressionalDistrict: 120,
    street: 160, city: 120, province: 120,
  } },
  family: { column: "family_background", fields: {
    fatherName: 120, fatherOccupation: 120, fatherContact: 32,
    motherName: 120, motherOccupation: 120, motherContact: 32,
    guardianName: 120, guardianRelationship: 80, guardianContact: 32,
    numberOfSiblings: 2, householdIncomeRange: 80,
  } },
  education: { column: "educational_attainment", fields: {
    elementarySchool: 160, elementaryGraduationYear: 4, juniorHighSchool: 160,
    juniorHighGraduationYear: 4, seniorHighSchool: 160, seniorHighGraduationYear: 4,
    seniorHighStrand: 80, previousCollege: 160, previousCourse: 160,
    lastYearAttended: 4, honorsAwards: 500,
  } },
  employment: { column: "employment_background", fields: {
    employmentStatus: 32, employer: 160, position: 120, employerAddress: 255,
    employerContact: 32, yearsEmployed: 3, monthlyIncomeRange: 80,
  } },
};

const CHOICES = {
  campus: ["Manila"],
  indigenousPeople: ["Yes", "No", "Prefer not to say"],
  personWithDisabilities: ["Yes", "No", "Prefer not to say"],
  listahan: ["Yes", "No", "Prefer not to say"],
  gender: ["Female", "Male", "Other", "Prefer not to say"],
  civilStatus: ["Single", "Married", "Widowed", "Separated", "Prefer not to say"],
  employmentStatus: ["Not employed", "Employed", "Self-employed", "Other"],
};
const PHONE_FIELDS = new Set(["cellphoneNumber", "landlineNumber", "telefax", "fatherContact", "motherContact", "guardianContact", "employerContact"]);
const YEAR_FIELDS = new Set(["elementaryGraduationYear", "juniorHighGraduationYear", "seniorHighGraduationYear", "lastYearAttended"]);
const NUMERIC_RANGES = {
  age: [1, 120],
  heightCm: [20, 250],
  weightLbs: [1, 1000],
  numberOfSiblings: [0, 30],
  yearsEmployed: [0, 80],
};
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PHOTO_TYPES = {
  "image/jpeg": (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff,
  "image/png": (data) => data.length >= 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/webp": (data) => data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP",
};

function decodeSection(value) {
  return typeof value === "string" ? JSON.parse(value) : value;
}

function validateSection(section, input) {
  const definition = SECTIONS[section];
  if (!definition || !input || typeof input !== "object" || Array.isArray(input)) return null;
  const allowedFields = new Set(Object.keys(definition.fields));
  if (Object.keys(input).some((key) => !allowedFields.has(key))) return null;

  const output = {};
  for (const [key, maxLength] of Object.entries(definition.fields)) {
    const raw = input[key] ?? "";
    if (typeof raw !== "string" || raw.trim().length > maxLength) return null;
    const value = raw.trim();
    if (CHOICES[key] && value && !CHOICES[key].includes(value)) return null;
    if (PHONE_FIELDS.has(key) && value && !/^[0-9+(). -]+$/.test(value)) return null;
    if (YEAR_FIELDS.has(key) && value && (!/^\d{4}$/.test(value) || Number(value) < 1900 || Number(value) > new Date().getFullYear() + 10)) return null;
    if (NUMERIC_RANGES[key] && value) {
      const [min, max] = NUMERIC_RANGES[key];
      const numeric = Number(value);
      if (!Number.isFinite(numeric) || numeric < min || numeric > max) return null;
    }
    if (key === "emailAddress" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return null;
    if (key === "zipCode" && value && !/^[0-9-]{3,12}$/.test(value)) return null;
    output[key] = value;
  }
  return output;
}

export function studentProfileRouter(pool) {
  const router = express.Router();

  async function ensureProfile(studentId) {
    await pool.execute(
      `INSERT INTO student_profiles
       (student_id, personal_information, family_background, educational_attainment, employment_background)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE student_id = VALUES(student_id)`,
      [studentId, EMPTY_SECTION, EMPTY_SECTION, EMPTY_SECTION, EMPTY_SECTION],
    );
  }

  router.get("/", async (request, response) => {
    await ensureProfile(request.student.id);
    const [rows] = await pool.execute(
      `SELECT s.name, s.student_id, s.birthdate, s.program, s.year_level,
              p.personal_information, p.family_background, p.educational_attainment, p.employment_background
       FROM students s JOIN student_profiles p ON p.student_id = s.id
       WHERE s.id = ?`,
      [request.student.id],
    );
    const [photos] = await pool.execute(
      "SELECT updated_at FROM student_profile_photos WHERE student_id = ?",
      [request.student.id],
    );
    const profile = rows[0];
    response.json({
      identity: {
        fullName: profile.name,
        studentNumber: profile.student_id,
        birthDate: profile.birthdate,
        program: profile.program,
        yearLevel: profile.year_level,
      },
      sections: {
        personal: decodeSection(profile.personal_information),
        family: decodeSection(profile.family_background),
        education: decodeSection(profile.educational_attainment),
        employment: decodeSection(profile.employment_background),
      },
      photoUpdatedAt: photos[0]?.updated_at || null,
    });
  });

  router.get("/photo", async (request, response) => {
    const [rows] = await pool.execute(
      "SELECT mime_type, image_data FROM student_profile_photos WHERE student_id = ?",
      [request.student.id],
    );
    if (!rows[0]) return response.status(404).json({ error: "No profile photo has been uploaded." });
    response.set("X-Content-Type-Options", "nosniff");
    response.type(rows[0].mime_type).send(rows[0].image_data);
  });

  router.put(
    "/photo",
    studentProfileUpdateRateLimit,
    express.raw({ type: Object.keys(PHOTO_TYPES), limit: MAX_PHOTO_BYTES }),
    async (request, response) => {
      const mimeType = request.get("Content-Type")?.split(";")[0].trim().toLowerCase();
      const isValidPhoto = Buffer.isBuffer(request.body) && request.body.length > 0
        && request.body.length <= MAX_PHOTO_BYTES && PHOTO_TYPES[mimeType]?.(request.body);
      if (!isValidPhoto) return response.status(415).json({ error: "Upload a JPEG, PNG, or WebP image up to 2 MB." });
      await pool.execute(
        `INSERT INTO student_profile_photos (student_id, mime_type, image_data)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE mime_type = VALUES(mime_type), image_data = VALUES(image_data), updated_at = UTC_TIMESTAMP()`,
        [request.student.id, mimeType, request.body],
      );
      response.json({ uploaded: true });
    },
  );

  router.delete("/photo", studentProfileUpdateRateLimit, async (request, response) => {
    await pool.execute("DELETE FROM student_profile_photos WHERE student_id = ?", [request.student.id]);
    response.json({ deleted: true });
  });

  router.put("/:section", studentProfileUpdateRateLimit, async (request, response) => {
    const definition = SECTIONS[request.params.section];
    const sectionData = validateSection(request.params.section, request.body);
    if (!definition || !sectionData) return response.status(400).json({ error: "Profile section contains invalid or unsupported values." });
    await ensureProfile(request.student.id);
    await pool.execute(
      `UPDATE student_profiles SET ${definition.column} = ?, updated_at = UTC_TIMESTAMP() WHERE student_id = ?`,
      [JSON.stringify(sectionData), request.student.id],
    );
    response.json({ saved: true });
  });

  return router;
}
