// One drawing per college; anything unknown falls back to the building.
const ART = {
  COE: "M10 90h180M30 90V60l35-25h70l35 25v30M30 60h140M65 35v55M100 35v55M135 35v55M30 90l35-55 35 55 35-55 35 55M10 108q22-10 45 0t45 0 45 0 45 0", // truss bridge
  COS: "M40 60a60 20 0 1 0 120 0a60 20 0 1 0-120 0M70 8c20-8 80 84 60 104S50 16 70 8M130 8c-20-8-80 84-60 104s80-96 60-104M93 60a7 7 0 1 0 14 0a7 7 0 1 0-14 0M20 20h.1M180 30h.1M170 100h.1", // atom and stars
  CIT: "M80 40h40v40H80zM92 52h16v16H92zM90 40V15H40M110 40V25h50M120 50h40v-12M120 70h30v35h30M110 80v25M90 80v18H45M80 70H30v20M80 50H20V30M34 15h.1M166 25h.1M160 32h.1M180 105h.1M39 98h.1M30 96h.1", // circuit board
  CIE: "M30 15h140v72H30zM55 87l-12 25M145 87l12 25M45 35h50M45 50h35M45 65h45M130 34a14 14 0 0 1 8 26v10h-16V60a14 14 0 0 1 8-26M124 76h12", // chalkboard and lamp
  CAFA: "M20 112V70a40 40 0 0 1 80 0v42M38 112V72a22 22 0 0 1 44 0v40M10 112h180M145 14l-28 88M145 14l28 88M145 6v8M129 65q16 8 32 0", // arch and drafting compass
  CLA: "M20 20h90v52H65L45 90V72H20zM120 45h60v42h-12v18l-20-18h-28V72M38 38h54M38 54h38M135 60h30M135 72h20", // two voices
};

export default function CollegeArt({ code, fallback = null }) {
  if (!ART[code]) return fallback;
  return (
    <svg className="building college-art" viewBox="0 0 200 120" aria-hidden="true">
      <path d={ART[code]} fill="none" stroke="#f7efe2" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
