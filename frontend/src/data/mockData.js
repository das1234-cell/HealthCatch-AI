export const MOCK_DOCTORS_LIST = [
  { id: 1, name: 'Dr. Amit Patel', spec: 'Cardiologist', rating: '4.9', available: 'Available today', fee: '₹800', exp: '14 yrs exp', clinic: 'Metro Heart Centre, Kolkata' },
  { id: 2, name: 'Dr. Sneha Roy', spec: 'Clinical Psychologist', rating: '5.0', available: 'Next slot 14:00', fee: '₹1,200', exp: '10 yrs exp', clinic: 'MindCare Clinic, Salt Lake' },
  { id: 3, name: 'Dr. Rajesh Sharma', spec: 'General Physician', rating: '4.8', available: 'Available today', fee: '₹500', exp: '18 yrs exp', clinic: 'City Health Hospital, Howrah' },
  { id: 4, name: 'Dr. Priya Sengupta', spec: 'Dermatologist', rating: '4.9', available: 'Tomorrow 10:30', fee: '₹750', exp: '8 yrs exp', clinic: 'Apollo Skin Centre' },
  { id: 5, name: 'Dr. Vikram Malhotra', spec: 'Orthopedic Surgeon', rating: '4.9', available: 'Next slot 16:30', fee: '₹950', exp: '16 yrs exp', clinic: 'Fortis Bone & Joint, Delhi' },
  { id: 6, name: 'Dr. Ananya Roy', spec: 'Pediatric Specialist', rating: '5.0', available: 'Available today', fee: '₹700', exp: '12 yrs exp', clinic: 'Children Care Clinic, Kolkata' },
];

export const INITIAL_MARKET_ITEMS = [
  { id: 'item-1', title: 'Multivitamin Complex + Zinc', category: 'supplements', desc: 'Supports daily micronutrient baseline and immune defense.', price: 450, shop: 'Apollo Pharmacy' },
  { id: 'item-2', title: 'Omega 3 Triple Strength Fish Oil', category: 'supplements', desc: 'Concentrated EPA and DHA capsules for joint and cardiac support.', price: 899, shop: 'Wellness Medico' },
  { id: 'item-3', title: 'Digital Arm Blood Pressure Monitor', category: 'devices', desc: 'Oscillometric upper-arm cuff monitor with memory log.', price: 1799, shop: 'HealthTech Diagnostics' },
  { id: 'item-4', title: 'Chamomile Herbal Evening Tea', category: 'wellness', desc: 'Whole-flower caffeine-free infusion for evening wind-down.', price: 340, shop: 'AyurVeda Organic Stores' },
  { id: 'item-5', title: 'Memory Foam Lumbar Support', category: 'devices', desc: 'Contoured lower-back cushion for long desk sessions.', price: 1250, shop: 'ErgoLife India' },
  { id: 'item-6', title: 'Electrolyte Hydration Tablets', category: 'supplements', desc: 'Balanced magnesium, potassium, and sodium effervescent tabs.', price: 299, shop: 'FitFuel Nutrition' },
  { id: 'item-7', title: 'Fingertip OLED Pulse Oximeter', category: 'devices', desc: 'Reads peripheral oxygen saturation (SpO2) and pulse rate.', price: 850, shop: 'PulseMed India' },
  { id: 'item-8', title: 'First Aid Trauma Kit', category: 'wellness', desc: 'Sterile dressings, antiseptic wipes, burn gel, and medical tape.', price: 620, shop: 'CarePlus Direct' },
];

export const INITIAL_MEDICATIONS = [
  { id: 1, name: 'Vitamin D3 (1000 IU)', time: 'Morning with food', taken: true },
  { id: 2, name: 'Omega-3 Fish Oil (1000mg)', time: 'With lunch', taken: true },
  { id: 3, name: 'Magnesium Glycinate (200mg)', time: 'Before bed', taken: false },
];

export const INITIAL_CHALLENGES = [
  { id: 'c1', title: '10,000 daily steps', goal: 10000, current: 7420, xp: 120, joined: true, unit: 'steps' },
  { id: 'c2', title: 'Hydration target (3.0 L)', goal: 3000, current: 2000, xp: 80, joined: true, unit: 'ml' },
  { id: 'c3', title: '7-day low added sugar', goal: 7, current: 4, xp: 200, joined: true, unit: 'days' },
  { id: 'c4', title: '4-7-8 breathing sessions', goal: 10, current: 10, xp: 60, joined: true, unit: 'sessions' },
  { id: 'c5', title: '8-hour restorative sleep', goal: 8, current: 7.5, xp: 90, joined: true, unit: 'hrs' },
  { id: 'c6', title: '30m aerobic cardio', goal: 30, current: 25, xp: 110, joined: false, unit: 'min' },
];

export const INITIAL_VAULT_DOCUMENTS = [
  { id: 'v1', name: 'Comprehensive_Blood_Panel_2026.pdf', date: '2026-10-14', category: 'Lab Reports', size: '1.4 MB', summary: 'Complete metabolic panel, lipid profile, and CBC within reference intervals.' },
  { id: 'v2', name: 'Prescription_Dr_Amit_Patel.pdf', date: '2026-09-28', category: 'Prescriptions', size: '420 KB', summary: 'Vitamin D3 1000 IU once daily with breakfast; follow up in 8 weeks.' },
  { id: 'v3', name: 'Vaccination_Record_2026.pdf', date: '2026-06-11', category: 'Vaccines', size: '280 KB', summary: 'Annual seasonal immunization record logged and verified.' },
  { id: 'v4', name: 'Cardiac_ECG_Telemetry_Report.pdf', date: '2026-08-02', category: 'Lab Reports', size: '2.1 MB', summary: 'Normal sinus rhythm, resting heart rate 62 bpm.' },
];

export const INITIAL_FEED_POSTS = [
  { id: 1, name: 'Ankita Halder', time: '12m ago', text: 'Hit 10,000 steps for 14 straight days. Taking five-minute walking breaks between desk calls made the difference.', likes: 29, liked: false, comments: 5, category: 'Fitness', following: true },
  { id: 2, name: 'Dr. Sneha Roy', time: '2h ago', text: 'Clinical note for desk schedules: 90 seconds of slow 4-7-8 breathing helps settle elevated heart rate before high-pressure meetings.', likes: 65, liked: true, comments: 12, category: 'Mental Health', following: true },
  { id: 3, name: 'Rahul Bose', time: '5h ago', text: 'Swapped late-afternoon sweetened coffee for chamomile tea and plain water with electrolytes. Afternoon focus improved noticeably.', likes: 42, liked: false, comments: 8, category: 'Nutrition', following: false },
];

export const HEALTH_GROUPS = [
  { id: 'g1', name: 'Glycemic Balance Group', members: 2847, joined: false, desc: 'Practical low-glycemic meal pacing, movement after meals, and peer accountability.', challenge: '30-day low-glycemic meals', category: 'Chronic Care' },
  { id: 'g2', name: 'Morning Mobility Circle', members: 5612, joined: true, desc: 'Twenty-minute morning mobility and posture work for desk workers.', challenge: '7-day morning flow streak', category: 'Fitness' },
  { id: 'g3', name: 'Stress & Recovery Lab', members: 3920, joined: true, desc: 'Guided breathwork, burnout prevention, and evidence-based stress management.', challenge: '14-day evening reflection', category: 'Mental Health' },
  { id: 'g4', name: 'Cardio Endurance Cohort', members: 1234, joined: false, desc: 'Zone 2 walking, resting heart rate tracking, and blood pressure habits.', challenge: '5,000 daily steps for 30 days', category: 'Cardiac Care' },
  { id: 'g5', name: 'Clinical Nutrition Notes', members: 4441, joined: false, desc: 'Balanced whole-food meal prep, protein planning, and hydration targets.', challenge: '30-day whole-food lunch log', category: 'Nutrition' },
  { id: 'g6', name: 'Sleep Hygiene Lab', members: 2088, joined: false, desc: 'Evening light reduction, consistent wake times, and recovery scoring.', challenge: '10-day consistent bedtime', category: 'Sleep Health' },
];

export const HEALTHCARE_JOBS = [
  { id: 'j1', title: 'Senior Clinical Psychologist', org: 'Apollo Mental Health Institute', location: 'Kolkata, WB', type: 'Full-time', salary: '₹12–18 LPA', skills: ['CBT', 'DBT', 'Clinical assessment'], urgent: true, posted: '2 days ago' },
  { id: 'j2', title: 'Interventional Cardiologist', org: 'Fortis Heart Institute', location: 'Delhi NCR', type: 'Full-time', salary: '₹35–55 LPA', skills: ['PTCA', 'Echocardiography', 'Cath lab'], urgent: false, posted: '5 days ago' },
  { id: 'j3', title: 'Health Data Scientist', org: 'MedBridge Analytics', location: 'Remote / Bengaluru', type: 'Remote', salary: '₹18–28 LPA', skills: ['Python', 'FHIR', 'Clinical outcomes'], urgent: false, posted: '1 week ago' },
  { id: 'j4', title: 'Registered Clinical Dietitian', org: 'Max Super Specialty Hospital', location: 'Mumbai, MH', type: 'Part-time', salary: '₹6–10 LPA', skills: ['Clinical nutrition', 'Renal diet', 'Metabolic care'], urgent: true, posted: '3 days ago' },
  { id: 'j5', title: 'Telehealth Platform Engineer', org: 'CareGrid Systems', location: 'Remote', type: 'Remote', salary: '₹20–32 LPA', skills: ['React', 'FastAPI', 'WebRTC'], urgent: false, posted: 'Today' },
];

export const BLOOD_DONORS = [
  { name: 'Rohit Sharma', blood: 'O+', city: 'Kolkata, WB', lastDonated: 'Aug 2026', available: true, donations: 12 },
  { name: 'Priya Ghosh', blood: 'A-', city: 'Salt Lake, Kolkata', lastDonated: 'Sep 2026', available: true, donations: 7 },
  { name: 'Amit Das', blood: 'B+', city: 'Howrah, WB', lastDonated: 'Jul 2026', available: false, donations: 4 },
  { name: 'Sunita Mehra', blood: 'AB+', city: 'Dum Dum, Kolkata', lastDonated: 'Oct 2026', available: true, donations: 20 },
  { name: 'Kiran Verma', blood: 'O-', city: 'Barasat, WB', lastDonated: 'Nov 2026', available: true, donations: 15 },
  { name: 'Debapriya Sen', blood: 'A+', city: 'Jadavpur, Kolkata', lastDonated: 'Sep 2026', available: true, donations: 9 },
];

export const INITIAL_DM_CONTACTS = [
  { name: 'Dr. Amit Patel', role: 'Cardiologist', online: true, unread: 2 },
  { name: 'Dr. Sneha Roy', role: 'Clinical Psychologist', online: true, unread: 0 },
  { name: 'Ankita Halder', role: 'Health Circle peer', online: false, unread: 1 },
  { name: 'Care Coordinator', role: 'Clinic desk', online: true, unread: 0 },
];

export const INITIAL_CONVERSATIONS = {
  'Dr. Amit Patel': [
    { sender: 'them', text: 'Good morning Alex. I reviewed your latest heart rate log. Resting HR sits comfortably at 62 bpm.', time: '09:15' },
    { sender: 'me', text: 'Thank you Doctor. Should I stay with morning brisk walks or add light intervals?', time: '09:20' },
    { sender: 'them', text: 'Your blood pressure readings look steady at 118/76 mmHg. Adding two 20-minute interval sessions per week is a reasonable next step.', time: '09:25' },
  ],
  'Dr. Sneha Roy': [
    { sender: 'them', text: 'Remember to keep a 20-minute screen-free window before sleep tonight.', time: 'Yesterday' },
  ],
  'Ankita Halder': [
    { sender: 'them', text: 'Great consistency on the 10k step target this week.', time: '3h ago' },
  ],
  'Care Coordinator': [
    { sender: 'them', text: 'Your annual blood panel summary has been added to your Medical Vault.', time: '1d ago' },
  ],
};

export const SOUNDSCAPE_TRACKS = [
  { id: 'Rain', label: 'Steady rainfall', tone: 'Filtered pink noise for sleep' },
  { id: 'Ocean', label: 'Slow ocean swell', tone: 'Low-frequency tidal cadence' },
  { id: 'Forest', label: 'Quiet pine wind', tone: 'Mid-band focus ambience' },
  { id: 'Delta', label: '144 Hz harmonic drift', tone: 'Gentle low-frequency drone' },
];

export const BLOOD_GROUP_OPTIONS = [
  'O Positive (O+)',
  'O Negative (O-)',
  'A Positive (A+)',
  'A Negative (A-)',
  'B Positive (B+)',
  'B Negative (B-)',
  'AB Positive (AB+)',
  'AB Negative (AB-)',
];

export const INITIAL_AI_MESSAGE = {
  sender: 'bot',
  text: 'Share symptoms, nutrition questions, vitals readings, or attach a lab report for plain-language review.',
  meta: 'General · HealthCatch Assistant',
};

export const AI_MODES = [
  {
    id: 'general',
    label: 'General',
    personaTitle: 'AI Health Assistant',
    subtitle: 'Everyday vitals, lab reviews, medications, and preventive guidance',
    demoSubtitle: 'General assistant (3 demo prompts · sign in for lab PDF uploads)',
    placeholder: 'Ask about vitals, labs, medications, or wellness',
    quickPrompts: [
      'Explain a 118/76 mmHg reading',
      'How to reduce afternoon fatigue',
      'Hydration plan for 10k steps',
      'What do elevated neutrophils mean',
    ],
    initialMessage: INITIAL_AI_MESSAGE,
  },
  {
    id: 'symptoms',
    label: 'Symptoms',
    personaTitle: 'Clinical Symptom Specialist',
    subtitle: 'Structured symptom intake, duration check, and urgent red-flag guidance',
    demoSubtitle: 'Symptoms specialist (3 demo prompts · isolated symptom session)',
    placeholder: 'Describe your symptoms, when they began, and severity (1–10)',
    quickPrompts: [
      'Fever and body ache for 2 days',
      'Frontal headache with light sensitivity',
      'Dry cough lasting 5 days',
      'When should I visit urgent care?',
    ],
    initialMessage: {
      sender: 'bot',
      text: 'Clinical Symptom Specialist active. Tell me what symptoms you are noticing, when they started, their severity (1–10), and whether you have fever or pain.',
      meta: 'Symptoms · Triage Specialist',
    },
  },
  {
    id: 'mental_health',
    label: 'Counselor',
    personaTitle: 'Calm Wellness Counselor',
    subtitle: 'Supportive stress reflection, CBT reframing, anxiety grounding, and sleep wind-down',
    demoSubtitle: 'Counselor session (3 demo prompts · private calm check-in)',
    placeholder: 'Share what feels heavy, stressful, or hard to unwind from today',
    quickPrompts: [
      'Feeling overwhelmed and anxious today',
      'Guide me through 4-7-8 breathing',
      'My mind races before sleep',
      'How to decompress after work stress',
    ],
    initialMessage: {
      sender: 'bot',
      text: 'Counselor space open. Take your time—share what is on your mind or causing stress today, and we can work through grounding or practical coping steps together.',
      meta: 'Counselor · Mental Wellness',
    },
  },
  {
    id: 'nutrition',
    label: 'Nutrition',
    personaTitle: 'Preventive Nutrition Coach',
    subtitle: 'Whole-food meal balance, protein planning, glycemic pacing, and hydration',
    demoSubtitle: 'Nutrition coach (3 demo prompts · dedicated meal & hydration session)',
    placeholder: 'Ask about meal balance, protein targets, glycemic energy, or hydration',
    quickPrompts: [
      'High-protein vegetarian meal plan',
      'Balanced plate for steady afternoon energy',
      'Healthy evening snack swaps',
      'Daily protein & water targets for exercise',
    ],
    initialMessage: {
      sender: 'bot',
      text: 'Preventive Nutrition Coach active. Share your eating pattern, health goals, or dietary preferences so we can plan balanced meals and hydration targets.',
      meta: 'Nutrition · Diet & Metabolism Coach',
    },
  },
];

export const AI_MODE_CONFIG = Object.fromEntries(AI_MODES.map((m) => [m.id, m]));

export function createInitialModeThreads() {
  return AI_MODES.reduce((acc, m) => {
    acc[m.id] = [{ ...m.initialMessage }];
    return acc;
  }, {});
}

export const EMERGENCY_HOTLINES = [
  { country: 'National Emergency (India)', num: '112', desc: 'Police, fire, and medical dispatch' },
  { country: 'Ambulance Direct (India)', num: '108', desc: 'Emergency medical transport' },
  { country: 'Tele-MANAS Mental Health', num: '14416', desc: '24/7 toll-free mental health helpline' },
  { country: 'KIRAN Counseling Line', num: '1800-599-0019', desc: 'National mental health support' },
  { country: 'US / Canada Crisis Lifeline', num: '988', desc: 'Call or text suicide & crisis support' },
];
