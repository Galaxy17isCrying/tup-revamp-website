// Sample BSIT curriculum, [code, title, lec units, lab units, college]. Replace with the official one.
// Key is "year-term". A lab-only row (lec 0) shows as a Laboratory in schedules.
export const PROGRAM = "Bachelor of Science in Information Technology";
export const curriculum = {
  "1-1": [
    ["GE101", "Understanding the Self", 3, 0, "CLA"],
    ["GE102", "Mathematics in the Modern World", 3, 0, "COS"],
    ["CC101", "Introduction to Computing", 2, 0, "CIT"],
    ["CC101L", "Introduction to Computing, Laboratory", 0, 1, "CIT"],
    ["CC102", "Computer Programming 1", 2, 0, "CIT"],
    ["CC102L", "Computer Programming 1, Laboratory", 0, 1, "CIT"],
    ["PE1", "Physical Education 1", 2, 0, "CLA"],
    ["NSTP1", "National Service Training Program 1", 3, 0, "CLA"],
  ],
  "1-2": [
    ["GE103", "Purposive Communication", 3, 0, "CLA"],
    ["GE104", "Readings in Philippine History", 3, 0, "CLA"],
    ["CC103", "Computer Programming 2", 2, 0, "CIT"],
    ["CC103L", "Computer Programming 2, Laboratory", 0, 1, "CIT"],
    ["IT101", "Discrete Mathematics", 3, 0, "COS"],
    ["PE2", "Physical Education 2", 2, 0, "CLA"],
    ["NSTP2", "National Service Training Program 2", 3, 0, "CLA"],
  ],
  "2-1": [
    ["IT201", "Data Structures and Algorithms", 2, 0, "CIT"],
    ["IT201L", "Data Structures and Algorithms, Laboratory", 0, 1, "CIT"],
    ["IT202", "Object-Oriented Programming", 2, 0, "CIT"],
    ["IT202L", "Object-Oriented Programming, Laboratory", 0, 1, "CIT"],
    ["GE105", "Science, Technology and Society", 3, 0, "CLA"],
    ["IT203", "Human-Computer Interaction", 3, 0, "CIT"],
    ["PE3", "Physical Education 3", 2, 0, "CLA"],
  ],
  "2-2": [
    ["IT211", "Information Management", 2, 0, "CIT"],
    ["IT211L", "Information Management, Laboratory", 0, 1, "CIT"],
    ["IT212", "Computer Networking 1", 2, 0, "CIT"],
    ["IT212L", "Computer Networking 1, Laboratory", 0, 1, "CIT"],
    ["IT213", "Quantitative Methods", 3, 0, "COS"],
    ["GE106", "Ethics", 3, 0, "CLA"],
    ["PE4", "Physical Education 4", 2, 0, "CLA"],
  ],
  "3-1": [
    ["IT353", "Information Assurance and Security 1", 3, 0, "CIT"],
    ["ITE2", "IT Professional Elective 2", 3, 0, "CIT"],
    ["ITE3", "IT Professional Elective 3", 3, 0, "CIT"],
    ["IT312", "Computer Networking 2, Lecture", 2, 0, "CIT"],
    ["IT311L", "Computer Networking 2, Laboratory", 0, 1, "CIT"],
    ["IT332", "Advanced Database Systems, Lecture", 2, 0, "CIT"],
    ["IT331L", "Advanced Database Systems, Laboratory", 0, 1, "CIT"],
    ["CC312", "Web Development, Lecture", 2, 0, "CIT"],
    ["CC311L", "Web Development, Laboratory", 0, 1, "CIT"],
  ],
  "3-2": [
    ["IT321", "Systems Integration and Architecture", 3, 0, "CIT"],
    ["IT322", "Information Assurance and Security 2", 3, 0, "CIT"],
    ["IT323", "Mobile Application Development", 2, 0, "CIT"],
    ["IT323L", "Mobile Application Development, Laboratory", 0, 1, "CIT"],
    ["IT324", "Social and Professional Issues", 3, 0, "CLA"],
    ["ITE4", "IT Professional Elective 4", 3, 0, "CIT"],
    ["IT325", "Capstone Project 1", 3, 0, "CIT"],
  ],
  "4-1": [
    ["IT401", "Capstone Project 2", 3, 0, "CIT"],
    ["IT402", "Systems Administration and Maintenance", 2, 0, "CIT"],
    ["IT402L", "Systems Administration and Maintenance, Laboratory", 0, 1, "CIT"],
    ["ITE5", "IT Professional Elective 5", 3, 0, "CIT"],
    ["IT403", "Cloud Computing", 3, 0, "CIT"],
    ["GE107", "The Contemporary World", 3, 0, "CLA"],
  ],
  "4-2": [
    ["IT411", "Practicum (On-the-Job Training)", 0, 6, "CIT"],
    ["GE108", "Life and Works of Rizal", 3, 0, "CLA"],
    ["IT412", "IT Seminar and Career Preparation", 2, 0, "CIT"],
  ],
};

// The real 3rd-year 1st-semester slots from the original schedule page (section BSIT-3C-M).
export const fixedSlots = {
  "3-1": {
    ITE3: ["Tue", "11:00", "14:00"], IT353: ["Thu", "11:00", "14:00"], ITE2: ["Tue", "07:00", "10:00"],
    IT312: ["Fri", "09:00", "11:00"], IT311L: ["Mon", "11:00", "14:00"], IT332: ["Sat", "14:00", "16:00"],
    IT331L: ["Sat", "16:30", "19:30"], CC312: ["Fri", "11:00", "13:00"], CC311L: ["Wed", "07:00", "10:00"],
  },
};
