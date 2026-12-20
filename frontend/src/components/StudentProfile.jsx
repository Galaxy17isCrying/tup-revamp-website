import { useEffect, useState } from "react";

const STEPS = [
  { key: "personal", label: "Personal Information", table: "PERSONAL INFORMATION" },
  { key: "family", label: "Family Background", table: "FAMILY BACKGROUND" },
  { key: "education", label: "Educational Attainment", table: "EDUCATIONAL ATTAINMENT" },
  { key: "employment", label: "Employment Background", table: "EMPLOYMENT BACKGROUND" },
];
const PROGRAM_CHOICE = "BSIT - Bachelor of Science in Information Technology";
const YES_NO = [["Yes", "Yes"], ["No", "No"], ["Prefer not to say", "Prefer not to say"]];
const PERSONAL_GROUPS = [
  { title: "Application details", fields: [
    { key: "campus", label: "Campus", type: "select", options: [["Manila", "Manila"]] },
    { key: "department", label: "Department / college", type: "select", fromColleges: true },
    { key: "firstChoice", label: "1st choice", type: "select", options: [[PROGRAM_CHOICE, PROGRAM_CHOICE]] },
    { key: "learnerReferenceNumber", label: "Learner Reference Number", maxLength: 32 },
  ] },
  { title: "Personal details", fields: [
    { key: "birthPlace", label: "Birth Place", maxLength: 120 },
    { key: "citizenship", label: "Citizenship", maxLength: 80 },
    { key: "religion", label: "Religion", maxLength: 80 },
    { key: "gender", label: "Gender", type: "select", options: [["Female", "Female"], ["Male", "Male"], ["Other", "Other"], ["Prefer not to say", "Prefer not to say"]] },
    { key: "age", label: "Age", type: "number", min: 1, max: 120 },
    { key: "heightCm", label: "Height (cm)", type: "number", min: 20, max: 250, step: "0.1" },
    { key: "weightLbs", label: "Weight (lbs)", type: "number", min: 1, max: 1000, step: "0.1" },
    { key: "civilStatus", label: "Civil Status", type: "select", options: [["Single", "Single"], ["Married", "Married"], ["Widowed", "Widowed"], ["Separated", "Separated"], ["Prefer not to say", "Prefer not to say"]] },
    { key: "emailAddress", label: "Email Address", type: "email", maxLength: 254 },
    { key: "cellphoneNumber", label: "Cellphone Number", type: "tel", maxLength: 32 },
    { key: "landlineNumber", label: "Landline Number", type: "tel", maxLength: 32 },
    { key: "telefax", label: "Telefax", type: "tel", maxLength: 32 },
    { key: "financialSupport", label: "Means of Financial Support", maxLength: 120 },
    { key: "sponsors", label: "Name of Sponsor/s", maxLength: 255 },
    { key: "indigenousPeople", label: "Indigenous People (IP)", type: "select", options: YES_NO },
    { key: "personWithDisabilities", label: "Person with Disabilities (PWD)", type: "select", options: YES_NO },
    { key: "listahan", label: "Listahan", type: "select", options: YES_NO },
  ] },
  { title: "Permanent Address", fields: [
    { key: "addressUnit", label: "Unit #" },
    { key: "street", label: "Street", maxLength: 160 },
    { key: "barangay", label: "Barangay", maxLength: 120 },
    { key: "city", label: "City", maxLength: 120 },
    { key: "province", label: "Province", maxLength: 120 },
    { key: "zipCode", label: "Zip Code", maxLength: 12 },
    { key: "congressionalDistrict", label: "Congressional District", maxLength: 120 },
  ] },
];
const FAMILY_GROUPS = [{ title: "Family and guardian", fields: [
  { key: "fatherName", label: "Father's full name" },
  { key: "fatherOccupation", label: "Father's occupation" },
  { key: "fatherContact", label: "Father's contact number", type: "tel" },
  { key: "motherName", label: "Mother's full name" },
  { key: "motherOccupation", label: "Mother's occupation" },
  { key: "motherContact", label: "Mother's contact number", type: "tel" },
  { key: "guardianName", label: "Guardian's full name" },
  { key: "guardianRelationship", label: "Relationship to student" },
  { key: "guardianContact", label: "Guardian's contact number", type: "tel" },
  { key: "numberOfSiblings", label: "Number of siblings", type: "number", min: 0, max: 30 },
  { key: "householdIncomeRange", label: "Household income range" },
] }];
const EDUCATION_GROUPS = [
  { title: "Schools attended", fields: [
    { key: "elementarySchool", label: "Elementary school" },
    { key: "elementaryGraduationYear", label: "Elementary graduation year", type: "number", min: 1900, max: 2100 },
    { key: "juniorHighSchool", label: "Junior high school" },
    { key: "juniorHighGraduationYear", label: "Junior high graduation year", type: "number", min: 1900, max: 2100 },
    { key: "seniorHighSchool", label: "Senior high school" },
    { key: "seniorHighGraduationYear", label: "Senior high graduation year", type: "number", min: 1900, max: 2100 },
    { key: "seniorHighStrand", label: "Senior high strand" },
  ] },
  { title: "College and awards", fields: [
    { key: "previousCollege", label: "Previous college / university" },
    { key: "previousCourse", label: "Course / program" },
    { key: "lastYearAttended", label: "Last year attended", type: "number", min: 1900, max: 2100 },
    { key: "honorsAwards", label: "Honors and awards", type: "textarea", maxLength: 500, full: true },
  ] },
];
const EMPLOYMENT_GROUPS = [{ title: "Employment", fields: [
  { key: "employmentStatus", label: "Employment status", type: "select", options: [["Not employed", "Not employed"], ["Employed", "Employed"], ["Self-employed", "Self-employed"], ["Other", "Other"]] },
  { key: "employer", label: "Employer" },
  { key: "position", label: "Position / occupation" },
  { key: "employerContact", label: "Employer contact number", type: "tel" },
  { key: "employerAddress", label: "Employer address", type: "textarea", maxLength: 255, full: true },
  { key: "yearsEmployed", label: "Years employed", type: "number", min: 0, max: 80 },
  { key: "monthlyIncomeRange", label: "Monthly income range" },
] }];
const GROUPS = { personal: PERSONAL_GROUPS, family: FAMILY_GROUPS, education: EDUCATION_GROUPS, employment: EMPLOYMENT_GROUPS };

function ageFromBirthDate(birthDate) {
  if (!birthDate) return "";
  const [year, month, day] = birthDate.split("-").map(Number);
  if (!year || !month || !day) return "";
  const today = new Date();
  return String(today.getFullYear() - year - (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day) ? 1 : 0));
}

function emptySections(identity) {
  return {
    personal: {
      campus: "Manila",
      department: "",
      firstChoice: PROGRAM_CHOICE,
      learnerReferenceNumber: "",
      birthPlace: "",
      citizenship: "",
      religion: "",
      cellphoneNumber: "",
      landlineNumber: "",
      telefax: "",
      financialSupport: "",
      sponsors: "",
      indigenousPeople: "",
      personWithDisabilities: "",
      listahan: "",
      gender: "",
      age: ageFromBirthDate(identity?.birthDate),
      heightCm: "",
      weightLbs: "",
      civilStatus: "",
      emailAddress: "",
      addressUnit: "",
      barangay: "",
      zipCode: "",
      congressionalDistrict: "",
      street: "",
      city: "",
      province: "",
    },
    family: {
      fatherName: "", fatherOccupation: "", fatherContact: "", motherName: "", motherOccupation: "",
      motherContact: "", guardianName: "", guardianRelationship: "", guardianContact: "",
      numberOfSiblings: "", householdIncomeRange: "",
    },
    education: {
      elementarySchool: "", elementaryGraduationYear: "", juniorHighSchool: "",
      juniorHighGraduationYear: "", seniorHighSchool: "", seniorHighGraduationYear: "",
      seniorHighStrand: "", previousCollege: "", previousCourse: "", lastYearAttended: "", honorsAwards: "",
    },
    employment: {
      employmentStatus: "Not employed", employer: "", position: "", employerAddress: "",
      employerContact: "", yearsEmployed: "", monthlyIncomeRange: "",
    },
  };
}

function ProfileField({ field, value, colleges, onChange }) {
  const id = `profile-${field.key}`;
  const options = field.fromColleges
    ? colleges.map((college) => [college.code, `${college.code} — ${college.name}`])
    : field.options;
  return (
    <div className={`field profile-field${field.full ? " full" : ""}`}>
      <label htmlFor={id}>{field.label}</label>
      {field.type === "select" ? (
        <select id={id} value={value} onChange={(event) => onChange(field.key, event.target.value)}>
          <option value="">Choose...</option>
          {(options || []).map(([optionValue, label]) => <option key={optionValue} value={optionValue}>{label}</option>)}
        </select>
      ) : field.type === "textarea" ? (
        <textarea id={id} maxLength={field.maxLength} rows={3} value={value} onChange={(event) => onChange(field.key, event.target.value)} />
      ) : (
        <input
          id={id}
          type={field.type || "text"}
          min={field.min}
          max={field.max}
          step={field.step}
          maxLength={field.maxLength}
          value={value}
          onChange={(event) => onChange(field.key, event.target.value)}
        />
      )}
    </div>
  );
}

export default function StudentProfile({ colleges = [] }) {
  const [profile, setProfile] = useState(null);
  const [sections, setSections] = useState(null);
  const [activeStep, setActiveStep] = useState(0);
  const [photoUrl, setPhotoUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const currentStep = STEPS[activeStep];

  useEffect(() => {
    let active = true;
    fetch("/api/student/profile")
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) {
          window.location.href = "/student-access.html";
          throw new Error("Sign in to view your profile.");
        }
        if (!response.ok) throw new Error(data.error || "Unable to load your profile.");
        return data;
      })
      .then((data) => {
        if (!active) return;
        const defaults = emptySections(data.identity);
        const loaded = Object.fromEntries(
          STEPS.map((step) => [step.key, { ...defaults[step.key], ...(data.sections[step.key] || {}) }]),
        );
        setProfile(data);
        setSections(loaded);
        setPhotoUrl(data.photoUpdatedAt ? `/api/student/profile/photo?v=${encodeURIComponent(data.photoUpdatedAt)}` : null);
      })
      .catch((reason) => { if (active) setError(reason.message || "Unable to load your profile."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateField = (key, value) => {
    setSections((current) => ({
      ...current,
      [currentStep.key]: { ...current[currentStep.key], [key]: value },
    }));
    setNotice("");
  };

  const saveSection = async (event, continueNext = false) => {
    event?.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/student/profile/${currentStep.key}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sections[currentStep.key]),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.href = "/student-access.html";
        throw new Error("Sign in to save your profile.");
      }
      if (!response.ok) throw new Error(data.error || "Unable to save this section.");
      setNotice(`${currentStep.label} saved.`);
      if (continueNext && activeStep < STEPS.length - 1) setActiveStep((step) => step + 1);
    } catch (reason) {
      setError(reason.message || "Unable to save this section.");
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError("Choose a JPEG, PNG, or WebP image up to 2 MB.");
      return;
    }
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/student/profile/photo", {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.href = "/student-access.html";
        throw new Error("Sign in to update your photo.");
      }
      if (!response.ok) throw new Error(data.error || "Unable to upload your photo.");
      setPhotoUrl(`/api/student/profile/photo?v=${Date.now()}`);
      setNotice("Profile photo updated.");
    } catch (reason) {
      setError(reason.message || "Unable to upload your photo.");
    } finally {
      setUploading(false);
    }
  };

  const removePhoto = async () => {
    setUploading(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/student/profile/photo", { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        window.location.href = "/student-access.html";
        throw new Error("Sign in to update your photo.");
      }
      if (!response.ok) throw new Error(data.error || "Unable to remove your photo.");
      setPhotoUrl(null);
      setNotice("Profile photo removed.");
    } catch (reason) {
      setError(reason.message || "Unable to remove your photo.");
    } finally {
      setUploading(false);
    }
  };

  if (loading) return <section className="profile-page"><p role="status">Loading your profile...</p></section>;
  if (error && !profile) return <section className="profile-page"><p className="profile-alert" role="alert">{error}</p></section>;
  if (!profile || !sections) return null;

  const groups = GROUPS[currentStep.key];
  const sectionValues = sections[currentStep.key];
  const initials = profile.identity.fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <section className="profile-page" aria-labelledby="student-profile-title">
      <div className="profile-heading">
        <div><p className="profile-kicker">STUDENT RECORD <span>/ PRIVATE</span></p><h2 id="student-profile-title">Your profile</h2></div>
        <p>Keep your student information up to date. Only your account can access this profile.</p>
      </div>
      <div className="profile-card">
        <header className="profile-identity">
          <div className="profile-photo-wrap">
            {photoUrl ? <img className="profile-photo" src={photoUrl} alt={`Profile of ${profile.identity.fullName}`} /> : <div className="profile-photo profile-photo-placeholder" aria-label="No profile photo uploaded">{initials}</div>}
            <label className="profile-photo-action">
              <input className="profile-file-input" type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadPhoto} disabled={uploading} />
              {uploading ? "Updating..." : photoUrl ? "Change photo" : "Add photo"}
            </label>
            {photoUrl && <button className="profile-photo-remove" type="button" onClick={removePhoto} disabled={uploading}>Remove</button>}
          </div>
          <div className="profile-identity-copy">
            <p className="profile-section-kicker">STUDENT PROFILE</p>
            <h3>{profile.identity.fullName}</h3>
            <p>{profile.identity.studentNumber} <span>·</span> {profile.identity.program}</p>
            <p>Birth date: {profile.identity.birthDate}</p>
          </div>
        </header>

        <nav className="profile-stepper" aria-label="Profile sections">
          {STEPS.map((step, index) => (
            <button key={step.key} type="button" className={index === activeStep ? "active" : index < activeStep ? "visited" : ""} aria-current={index === activeStep ? "step" : undefined} onClick={() => { setActiveStep(index); setNotice(""); setError(""); }}>
              <span className="profile-step-number">STEP {index + 1}</span><span className="profile-step-label">{step.label}</span>
            </button>
          ))}
        </nav>

        <form className="profile-form" onSubmit={(event) => saveSection(event, true)}>
          <div className="profile-form-heading"><span className="profile-person-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2Z" /></svg></span><h3>{currentStep.table}</h3></div>
          {groups.map((group) => (
            <fieldset className="profile-fieldset" key={group.title}>
              <legend>{group.title}</legend>
              <div className="profile-fields">
                {group.fields.map((field) => (
                  <ProfileField key={field.key} field={field} value={sectionValues[field.key] ?? ""} colleges={colleges} onChange={updateField} />
                ))}
              </div>
            </fieldset>
          ))}
          {error && <p className="profile-alert" role="alert">{error}</p>}
          {notice && <p className="profile-notice" role="status">{notice}</p>}
          <div className="profile-form-footer">
            <button className="profile-save-secondary" type="button" onClick={(event) => saveSection(event)} disabled={saving}>{saving ? "Saving..." : "Save section"}</button>
            <div className="profile-step-actions">
              {activeStep > 0 && <button className="profile-previous" type="button" onClick={() => setActiveStep((step) => step - 1)}>Previous step</button>}
              <button className="profile-save" type="submit" disabled={saving}>{saving ? "Saving..." : activeStep === STEPS.length - 1 ? "Save profile" : "Save and continue"} <span aria-hidden="true">→</span></button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
