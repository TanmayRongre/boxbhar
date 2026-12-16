// Content for the landing page sections. Keeping copy/data separate from
// presentation makes the sections easy to reorder or edit.
import {
  BadgeCheck,
  Camera,
  Package,
  QrCode,
  Route,
  ShieldCheck,
  Truck,
  Wallet
} from 'lucide-react';

export const NAV_LINKS = [
  { label: 'The problem', href: '#problem' },
  { label: 'How it works', href: '#how' },
  { label: 'Calculator', href: '#calc' },
  { label: 'Trust', href: '#trust' },
  { label: 'FAQ', href: '#faq' }
];

export const HERO_STATS = [
  { value: '25%', label: 'Slot lock token' },
  { value: '15 min', label: 'Guaranteed hold' },
  { value: '>20%', label: 'Variance goes to Ops review' }
];

export const TRUCK = {
  capacityCbm: 30,
  others: [6, 4, 2, 2],
  otherColors: ['#12587F', '#7A5400', '#0B6E52', '#39424B']
};

export const ROLES = [
  {
    id: 'exporter',
    eyebrow: 'Exporters & Traders',
    title: 'Small cargo, no full-truck price',
    summary: '300 kg or 2 CBM to JNPT shouldn’t cost a whole truck. Book only the space your cartons take.',
    accent: 'signal',
    icon: Package,
    cta: { label: 'Find truck space', to: '/app' },
    points: [
      'Pay by kg or CBM — not a whole truck',
      '25% token locks your slot for 15 minutes',
      'QR lorry receipt on pickup, e-POD on delivery'
    ]
  },
  {
    id: 'fleet',
    eyebrow: 'Fleet Owners & LSPs',
    title: 'Fill the empty part of your deck',
    summary: 'Running at 60% load wastes margin. List your free space and let exporters fill it.',
    accent: 'jade',
    icon: Truck,
    cta: { label: 'List empty space', to: '/app' },
    points: [
      'List free kg/CBM — or snap a photo of the empty bed',
      'Token collected upfront, 80% advance on departure',
      '±20% weight variance settled automatically'
    ]
  }
];

export const HOW_STEPS = [
  {
    n: '01',
    icon: Route,
    title: 'Search or AI-estimate',
    desc: 'Match by route, cutoff, kg/CBM — or snap a cargo photo for instant AI box & volume estimation.'
  },
  {
    n: '02',
    icon: Wallet,
    title: 'Lock with 25% token',
    desc: '15-minute exclusive hold while you pay 25%. Contacts unlock immediately after payment.'
  },
  {
    n: '03',
    icon: Camera,
    title: 'OTP + photo loading',
    desc: 'Driver verifies 4-digit pickup OTP, uploads 2–4 loading photos, and records actual scale weight.'
  },
  {
    n: '04',
    icon: QrCode,
    title: 'e-LR QR & e-POD',
    desc: 'Digital Lorry Receipt with public QR is issued automatically; delivery OTP + e-POD triggers settlement.'
  }
];

export const TRUST_ITEMS = [
  {
    icon: ShieldCheck,
    title: 'Verified KYC & Fleet',
    desc: 'GSTIN, PAN, IEC, RC, insurance, fitness & permits are verified before any transporter can list trips.'
  },
  {
    icon: BadgeCheck,
    title: 'Accuracy Score (0–100)',
    desc: 'Weighted across capacity accuracy (40%), punctuality (35%), and fulfilment (25%). Below 50 suspends listings.'
  },
  {
    icon: Wallet,
    title: 'Escrow-style Split Flow',
    desc: '25% token locks space, 75% balance due only after verified loading photos, 80% advance released on departure.'
  }
];

export const FAQS = [
  [
    'Who is BoxBhar for?',
    'Small and mid-size exporters, manufacturers and traders across Western Maharashtra sending 50 kg to 5 tonnes, plus fleet owners who want paid cargo for empty deck space.'
  ],
  [
    'How is freight calculated? Weight or volume?',
    'Volumetric weight = L × W × H (cm) / 6000. Chargeable weight is the higher of actual weight, volumetric weight, or the trip minimum. If volume dominates and the truck has a per-CBM rate, it is billed by CBM.'
  ],
  [
    'When are phone numbers and contact details shared?',
    'Contact details stay masked until the trader pays the 25% slot token and locks the space. After that, pickup and delivery coordination details unlock.'
  ],
  [
    'What happens if actual loaded weight differs from declared?',
    'Within 5% the balance stays as quoted. Above 5% the booking is repriced and the difference is added to the 75% balance due before departure. Above 20%, BoxBhar Ops reviews the loading photos and settles fairly.'
  ]
];
