import { CARGO_PARTNERS } from '../src/data/cargoPartners.ts';
import type { ChatHistoryItem } from '../src/utils/chatAssistantUtils.ts';

export interface KnowledgeChunk {
  id: string;
  title: string;
  keywords: string[];
  content: string;
}

function buildCargoPartnerKnowledgeContent(): string {
  const summaries = CARGO_PARTNERS.map((p) => {
    const regions = p.serviceRegions.map((r) => r.country).slice(0, 14).join(', ');
    const hq = p.addresses[0]
      ? `${p.addresses[0].city}: ${p.addresses[0].addressLine}`
      : '';
    const wa = p.contacts.whatsapp.map((c) => `${c.label}: ${c.value}`).join(', ');
    const vb = p.contacts.viber.map((c) => `${c.label}: ${c.value}`).join(', ');
    const fb = p.contacts.facebook.map((f) => f.url).join(', ');
    return [
      `- ${p.name} (${p.shortName || p.categoryLabel}): ${p.tagline}`,
      `  Regions: ${regions}`,
      hq ? `  Warehouse: ${hq}` : '',
      p.businessHours?.summary ? `  Hours: ${p.businessHours.summary}` : '',
      wa ? `  WhatsApp: ${wa}` : '',
      vb ? `  Viber: ${vb}` : '',
      fb ? `  Facebook: ${fb}` : '',
      p.volumetricRule ? `  Volumetric Rule: ${p.volumetricRule}` : '',
      `  Accepted: ${p.acceptedCargo.slice(0, 4).join('; ')}`,
    ]
      .filter(Boolean)
      .join('\n');
  });

  return [
    'LuuKyone Verified Cargo Partners (live directory):',
    ...summaries,
    '- Commercial cargo partners handle heavy boxes, commercial samples, and regular door-to-door shipments when personal luggage space is insufficient.',
  ].join('\n');
}

export const KNOWLEDGE_CHUNKS: KnowledgeChunk[] = [
  {
    id: 'contact_dial_codes_ner',
    title: 'Mandatory Contact, Facebook & Country Dial-Code Rules',
    keywords: [
      'post', 'trip', 'edit', 'update', 'change', 'add', 'phone', 'whatsapp', 'viber',
      'facebook', 'fb', 'telegram', 'contact', 'number', 'code', 'area code', 'link', 'profile',
      'တင်', 'ခရီး', 'ဖုန်း', 'နံပါတ်', 'ပြင်', 'ထည့်', 'ဖေ့စ်ဘွတ်', 'လင့်', '09', '08', '06', '+95', '+66', '+65', '+33',
    ],
    content: [
      'Mandatory Contact & Formatting Rules:',
      '- NEVER proceed or finalize a trip with zero contacts. If no contact method is given, firmly and politely ask for at least one (WhatsApp, Viber, Telegram, Facebook URL, or Phone).',
      '- Distinguish channels carefully: `phone`, `whatsapp`, `viber`, `telegram` (@handle), and `facebook` (profile/post/page URL).',
      '- Facebook URLs: Map valid Facebook profile/post/page URLs directly to `facebook`. If malformed, incomplete, or not clearly a Facebook URL, ask the user to confirm or re-enter it.',
      '- Phone Country/Area Codes: Convert Burmese numerals (၀-၉) to ASCII. If missing country code, infer ONLY when unambiguous from route/context (`+95` Myanmar, `+66` Thailand, `+65` Singapore, `+60` Malaysia, `+33` France, `+1` US/Canada, `+81` Japan, `+82` Korea, `+44` UK, `+61` AU, `+971` UAE) AND explicitly ask the user to confirm the normalized number before finalizing.',
      '- If ambiguous (cannot reliably determine country/area code), DO NOT guess — ask the user directly.',
    ].join('\n'),
  },
  {
    id: 'trip_posting_fewshot',
    title: 'Date Calculation, Normalization & Confirmation Gate Examples',
    keywords: [
      'post', 'create', 'fly', 'flying', 'travel', 'baggage', 'luggage', 'kg', 'announcement',
      'confirm', 'yes', 'ok', 'date', 'bkk', 'rgn', 'cdg', 'paris', 'yangon', 'bangkok',
      'တင်', 'သွား', 'ပြန်', 'သယ်', 'ကီလို', 'ဘန်ကောက်', 'ရန်ကုန်', 'စင်ကာပူ', 'မန္တလေး', 'ဟုတ်', 'အတည်ပြု',
    ],
    content: [
      'Date Math, Location Normalization & Ambiguity Gate Protocol:',
      '- Date rule: `drop_off_last_day = travel_date - 1 day`; `arrival_date = travel_date + 2 days` (unless user specified and confirmed another date). Show derived dates briefly: e.g. "Departure: 2026-05-10 → Drop-off last day: 2026-05-09, Arrival: 2026-05-12".',
      '- City/Country normalization: BKK → Bangkok, Thailand; Yangon / RGN → Yangon, Myanmar; CDG / Paris 18e → Paris, France. If city could belong to multiple countries, ask before filling.',
      '- Two-Step Confirmation Flow:',
      '  Step A (First message with derived dates, inferred phone code, or any unclear detail): Do NOT set `userConfirmed=true`. List unclear/derived items and ask the user to confirm.',
      '  Example A: User says "Flying BKK to RGN 2026-05-10, 12kg, docs/clothes, Viber 09791234567" -> Reply asking to confirm: (1) Departure: 2026-05-10 → Drop-off last day: 2026-05-09, Arrival: 2026-05-12; (2) Inferred Viber +959791234567.',
      '  Step B (User confirms "Yes, looks good"): Now call `create_trip` with `userConfirmed=true` and verified ISO dates/contacts to generate the submission card.',
    ].join('\n'),
  },
  {
    id: 'trip_editing_management',
    title: 'Trip Editing & Status Management',
    keywords: [
      'edit', 'update', 'change', 'modify', 'date', 'weight', 'status', 'complete', 'completed',
      'full', 'booked', 'pause', 'my trip', 'posted', 'listing', 'ပြင်', 'ပြောင်း', 'ဖျက်', 'ပြည့်', 'ပြီး',
    ],
    content: [
      'Trip Editing & Status Rules:',
      '- Use `list_my_trips` when the user wants to inspect their posted listings.',
      '- Use `update_trip` to change `travelDate`, `dropOffLastDay`, `arrivalDate`, `availableWeight`, `origin`, `destination`, `notes`, `phone`, `whatsapp`, `viber`, `telegram`, or `facebook`. Unmentioned contact fields are preserved automatically.',
      '- Use `update_trip_status` (`active`, `fully_booked`, or `completed`) when the user says their luggage is full/booked or the trip is finished.',
    ].join('\n'),
  },
  {
    id: 'trip_search_comparison',
    title: 'Trip Search, Identical Trips & Route Comparison',
    keywords: [
      'find', 'search', 'identical', 'same', 'similar', 'duplicate', 'compare', 'other',
      'alternative', 'different', 'available', 'traveler', 'trip', 'route', 'kg', 'fee', 'free',
      'ရှာ', 'တူ', 'တူညီ', 'ခရီးစဉ်', 'တခြား', 'နှိုင်းယှဉ်',
    ],
    content: [
      'Trip Search & Identical/Similar Comparison Rules:',
      '- Use `search_trips` whenever users look for trips, compare travelers on a route, or ask for "identical trips" / "same trip with other info" (set `findIdenticalOrSimilar: true`).',
      '- Use `minWeightKg`, `serviceFeeType` (`free`, `voluntary_tip`, `shared_cost`), `travelDate`, and `keyword` when the user filters by extra criteria or notes.',
      '- Summarize the actual returned trips directly (comparing dates, kg capacity, fees, notes, and contacts) and never give canned filler if 0 trips match.',
    ].join('\n'),
  },
  {
    id: 'cargo_partners_rag',
    title: 'Cargo Partners Directory',
    keywords: [
      'cargo', 'khint power', 'freight', 'warehouse', 'shipping', 'company', 'business',
      'air cargo', 'sea', 'door to door', 'okkala', 'yangon', 'germany', 'kilo rate',
      'ကာဂို', 'ကုန်', 'ဂိုဒေါင်', 'အိမ်အရောက်', 'ခင့်ပါဝါ',
    ],
    content: buildCargoPartnerKnowledgeContent(),
  },
  {
    id: 'aviation_safety_customs',
    title: 'Aviation Safety & Customs Rules',
    keywords: [
      'allow', 'allowed', 'prohibit', 'prohibited', 'ban', 'safe', 'safety', 'powerbank',
      'battery', 'lithium', 'liquid', 'perfume', 'food', 'medicine', 'laptop', 'electronics',
      'customs', 'tsa', 'iata', 'ရေမွှေး', 'ဘက်ထရီ', 'ပဝါဘဏ်', 'ဆေး', 'အစားအသောက်', 'ခွင့်ပြု', 'တားမြစ်',
    ],
    content: [
      'LuuKyone & Aviation Safety Guidelines:',
      '- Strictly inspect all parcels unsealed BEFORE packing/check-in; never accept sealed mystery packages.',
      '- Powerbanks & spare lithium batteries: PROHIBITED in checked baggage; small consumer powerbanks (<100Wh) only in traveler carry-on if permitted by airline.',
      '- Liquids, gels, perfumes, aerosols: Max 100ml per container in carry-on liquids bag; larger sealed retail bottles only in checked baggage with leak-proof padding.',
      '- Packaged dry snacks/spices (properly factory-sealed) are normally fine; fresh meat, dairy, alcohol, flammables, weapons, and controlled drugs are prohibited.',
    ].join('\n'),
  },
  {
    id: 'volumetric_pricing_platform',
    title: 'Volumetric Calculator & Fee Structure',
    keywords: [
      'volumetric', 'volume', 'dimension', 'cm', 'size', 'box', 'calculate', 'chargeable',
      'fee', 'cost', 'price', 'tip', 'free', 'verify', 'verified', 'trust', 'how', 'use',
      'အရွယ်', 'တွက်', 'စျေး', 'အခကြေးငွေ', 'ဘယ်လို', 'စိတ်ချ',
    ],
    content: [
      'Volumetric Weight & Platform Rules:',
      '- Traveler baggage volumetric rule: (L × W × H cm) ÷ 5,000 = Volumetric kg (use `calculate_volumetric` tool). Chargeable weight is max(actual kg, volumetric kg).',
      '- Commercial cargo partners (e.g. Khint Power) may use ÷ 6,000 divisor.',
      '- LuuKyone fee models: `free` (goodwill help), `voluntary_tip`, or `shared_cost` agreed directly between traveler & sender.',
      '- Trust badges: Travelers signed in with verified Google accounts display a Google Verified badge.',
    ].join('\n'),
  },
];

function scoreChunk(chunk: KnowledgeChunk, combinedLower: string, lastLower: string): number {
  let score = 0;
  for (const kw of chunk.keywords) {
    if (lastLower.includes(kw)) {
      score += 3;
    } else if (combinedLower.includes(kw)) {
      score += 1;
    }
  }
  return score;
}

/**
 * Lightweight zero-dependency RAG retriever: selects top domain knowledge
 * and few-shot chunks tailored to the user's current intent without inflating
 * prompt tokens or slowing client bundle load.
 */
export function retrieveAssistantKnowledge(
  lastUserMessage: string,
  history: ChatHistoryItem[] = [],
  maxChunks: number = 3
): KnowledgeChunk[] {
  const lastLower = (lastUserMessage || '').toLowerCase();
  const recentText = history
    .slice(-4)
    .map((m) => m.content)
    .join(' ')
    .toLowerCase();
  const combinedLower = `${lastLower} ${recentText}`;

  const scored = KNOWLEDGE_CHUNKS.map((chunk) => ({
    chunk,
    score: scoreChunk(chunk, combinedLower, lastLower),
  }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const selected = scored.slice(0, Math.max(1, maxChunks)).map((s) => s.chunk);

  if (selected.length === 0) {
    return KNOWLEDGE_CHUNKS.filter(
      (c) => c.id === 'volumetric_pricing_platform' || c.id === 'trip_posting_fewshot'
    );
  }

  return selected;
}
