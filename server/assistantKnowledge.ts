import { CARGO_PARTNERS } from '../src/data/cargoPartners.ts';
import type { ChatHistoryItem } from '../src/utils/chatAssistantUtils.ts';

export interface KnowledgeChunk {
  id: string;
  title: string;
  keywords: string[];
  alwaysIncludeForPostOrEdit?: boolean;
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
    title: 'Smart Contact & Country Code Rules',
    alwaysIncludeForPostOrEdit: true,
    keywords: [
      'post', 'trip', 'edit', 'update', 'change', 'add', 'phone', 'whatsapp', 'viber',
      'facebook', 'fb', 'telegram', 'contact', 'number', 'code', 'area code', 'link', 'profile',
      'တင်', 'ခရီး', 'ဖုန်း', 'နံပါတ်', 'ပြင်', 'ထည့်', 'ဖေ့စ်ဘွတ်', 'လင့်', '09', '08', '06', '+95', '+66', '+65',
    ],
    content: [
      'Contact Identification & Country Dial-Code Rules:',
      '- Distinguish channels carefully: `phone` (voice/mobile), `whatsapp`, `viber`, `telegram` (@handle), and `facebook` (profile URL/username).',
      '- Convert Burmese digits (၀-၉) to ASCII digits and normalize WhatsApp & Viber numbers to full E.164 `+<countryCode><subscriber>` format (drop leading trunk `0` after adding dial code):',
      '  • Myanmar (+95): local `09xxxxxxxxx` -> `+959xxxxxxxxx`',
      '  • Thailand (+66): local `06x`/`08x`/`09x` (10 digits) -> `+666...` / `+668...` / `+669...`',
      '  • Singapore (+65): 8-digit `[689]xxxxxxx` -> `+65xxxxxxxx`',
      '  • Malaysia (+60): `01xxxxxxxx` -> `+601xxxxxxxx`',
      '  • Japan (+81): `070`/`080`/`090` -> `+8170...`/`+8180...`/`+8190...`',
      '  • South Korea (+82): `010xxxxxxxx` -> `+8210xxxxxxxx`',
      '  • USA/Canada (+1): 10 digits -> `+1xxxxxxxxxx` | UK (+44): `07...` -> `+447...`',
      '  • Australia (+61): `04...` -> `+614...` | UAE (+971): `05...` -> `+9715...` | Taiwan (+886): `09...` -> `+8869...` | Hong Kong (+852): 8-digit -> `+852...`',
      '- If a user writes "same for WhatsApp & Viber" or "WA/Viber: 0812345678", populate BOTH `whatsapp` and `viber` with normalized `+<code...>` numbers.',
      '- Always place Facebook profile links/pages (e.g. `https://facebook.com/...`, `fb.com/...`, `FB: @name`) into the `facebook` contact parameter.',
    ].join('\n'),
  },
  {
    id: 'trip_posting_fewshot',
    title: 'Few-Shot Trip Extraction Examples',
    alwaysIncludeForPostOrEdit: true,
    keywords: [
      'post', 'create', 'fly', 'flying', 'travel', 'baggage', 'luggage', 'kg', 'announcement',
      'တင်', 'သွား', 'ပြန်', 'သယ်', 'ကီလို', 'ဘန်ကောက်', 'ရန်ကုန်', 'စင်ကာပူ', 'မန္တလေး', 'ကား', 'လေယာဉ်',
    ],
    content: [
      'Few-Shot Domain Extraction Examples:',
      'Example 1 (Mixed Burmese + English):',
      '  User: "ဘန်ကောက်ကနေ ရန်ကုန် 2027-02-14 ပြန်မယ် 12kg ရတယ်။\nစာရွက်စာတမ်းနဲ့ အဝတ်အစား သယ်ပေးမယ် ဘတ်ဂျက်သက်သာတယ်။\nPhone: 09791234567, WA/Viber: 0812345678, FB: https://facebook.com/mgmg.bkk"',
      '  Tool `create_trip`: origin="Bangkok, Thailand", destination="Yangon, Myanmar", travelDate="2027-02-14", availableWeight=12, notes="စာရွက်စာတမ်းနဲ့ အဝတ်အစား သယ်ပေးမယ် ဘတ်ဂျက်သက်သာတယ်။", phone="+959791234567", whatsapp="+66812345678", viber="+66812345678", facebook="https://facebook.com/mgmg.bkk"',
      'Example 2 (Update existing trip contacts/notes):',
      '  User: "Update my Viber to 09420011223 and add my Facebook link fb.com/su.hlaing"',
      '  Tool `update_trip`: viber="+959420011223", facebook="https://fb.com/su.hlaing"',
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
      '- Use `update_trip` to change `travelDate`, `availableWeight`, `origin`, `destination`, `notes` (announcement/letters/details), `phone`, `whatsapp`, `viber`, `telegram`, or `facebook`. Unmentioned contact fields are preserved automatically.',
      '- Use `update_trip_status` (`active`, `fully_booked`, or `completed`) when the user says their luggage is full/booked or the trip is finished.',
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
      '- Strictly inspect all parcels unsealed BEFORE packing/checkin; never accept sealed mystery packages.',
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

  // If the user hasn't triggered specific keywords yet (e.g. greeting or general question),
  // provide platform overview + trip posting few-shot so the assistant stays grounded.
  if (selected.length === 0) {
    return KNOWLEDGE_CHUNKS.filter(
      (c) => c.id === 'volumetric_pricing_platform' || c.id === 'trip_posting_fewshot'
    );
  }

  return selected;
}
