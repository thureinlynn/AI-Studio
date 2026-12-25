import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, verifyRequestAuth } from './security.ts';
import { retrieveAssistantKnowledge, type KnowledgeChunk } from './assistantKnowledge.ts';
import { fetchTripsForAssistantServer } from './firestoreTrips.ts';
import {
  addIsoDays,
  containsBurmese,
  findSimilarAndIdenticalTrips,
  formatDraftConfirmationReply,
  formatSearchConfirmationReply,
  getTodayIsoDate,
  normalizeContactBundle,
  normalizeUnicodeDigits,
  sanitizeChatHistory,
  sanitizeSearchTripsArgs,
  summarizeTripForAssistant,
  validateCreateTripArgs,
  type ChatHistoryItem,
} from '../src/utils/chatAssistantUtils.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const CREATE_TRIP_TOOL = {
  type: 'function' as const,
  name: 'create_trip',
  description:
    'Prepare a LuuKyone traveler luggage-sharing trip listing. NEVER guess silently when critical or ambiguous data is missing. Required: origin, destination, travelDate (YYYY-MM-DD), availableWeight (kg), notes, and at least ONE contact channel. Set userConfirmed=true ONLY after any derived dates, ambiguous cities/countries, Facebook URLs, or inferred phone country codes have been explicitly confirmed by the user.',
  parameters: {
    type: 'object',
    properties: {
      origin: {
        type: 'string',
        description: 'Normalized departure city and country, e.g. "Bangkok, Thailand", "Yangon, Myanmar", or "Paris, France".',
      },
      destination: {
        type: 'string',
        description: 'Normalized arrival city and country, e.g. "Yangon, Myanmar" or "Singapore, Singapore".',
      },
      travelDate: {
        type: 'string',
        description: 'Departure/travel date in ISO YYYY-MM-DD format. Must be today or a future date.',
      },
      dropOffLastDay: {
        type: 'string',
        description: 'Optional last drop-off date (YYYY-MM-DD). Defaults to travelDate - 1 day if omitted.',
      },
      arrivalDate: {
        type: 'string',
        description: 'Optional arrival/delivery date (YYYY-MM-DD). Defaults to travelDate + 2 days if omitted.',
      },
      availableWeight: {
        type: 'number',
        description: 'Available spare luggage weight in kilograms (number between 0.5 and 200).',
      },
      notes: {
        type: 'string',
        description: 'Trip announcement / description. Copy Myanmar text paragraphs or trip details provided by the user into this field.',
      },
      phone: {
        type: 'string',
        description: 'Voice/mobile phone number formatted with international country code (e.g. +959..., +668..., +336..., +1...).',
      },
      whatsapp: {
        type: 'string',
        description: 'WhatsApp number formatted with international country dial code.',
      },
      viber: {
        type: 'string',
        description: 'Viber number formatted with international country dial code.',
      },
      telegram: {
        type: 'string',
        description: 'Telegram @username or t.me link.',
      },
      facebook: {
        type: 'string',
        description: 'Valid Facebook profile, post, or page URL (e.g. https://facebook.com/username).',
      },
      userConfirmed: {
        type: 'boolean',
        description: 'Set true ONLY when the user has explicitly confirmed derived dates (travelDate - 1 / + 2), resolved city/country choices, Facebook link, and inferred phone country codes.',
      },
    },
    required: ['origin', 'destination', 'travelDate', 'availableWeight', 'notes'],
  },
};

const SEARCH_TRIPS_TOOL = {
  type: 'function' as const,
  name: 'search_trips',
  description:
    'Search existing active traveler luggage-sharing trips in the LuuKyone catalog, find identical/similar corridor trips, or compare same-route trips that have different dates, available kg, fee types, announcements, or contact details. Call this whenever a user asks to find, compare, check identical/duplicate trips, or browse travelers.',
  parameters: {
    type: 'object',
    properties: {
      origin: {
        type: 'string',
        description:
          'Optional departure city or country in English (e.g., "Los Angeles", "Bangkok", "Singapore"). Translate Burmese place names to English.',
      },
      destination: {
        type: 'string',
        description:
          'Optional arrival city or country in English (e.g., "Yangon", "Mandalay", "Myanmar", "Bangkok"). Translate Burmese place names to English.',
      },
      travelDate: {
        type: 'string',
        description: 'Optional travel or drop-off date in YYYY-MM-DD format.',
      },
      minWeightKg: {
        type: 'number',
        description: 'Optional minimum available luggage capacity required in kg.',
      },
      serviceFeeType: {
        type: 'string',
        enum: ['free', 'voluntary_tip', 'shared_cost'],
        description: 'Optional service fee preference filter.',
      },
      keyword: {
        type: 'string',
        description:
          'Optional keyword to match inside trip announcement/notes, accepted items, traveler name, flight number, or contact info.',
      },
      findIdenticalOrSimilar: {
        type: 'boolean',
        description:
          'Set true when the user asks to find identical trips, duplicate listings, or the same trip/route with other/different info (different dates, weight, fee, notes, or contacts).',
      },
    },
  },
};

const UPDATE_TRIP_TOOL = {
  type: 'function' as const,
  name: 'update_trip',
  description:
    'Update an existing traveler trip (change travelDate, dropOffLastDay, arrivalDate, availableWeight, announcement/notes info, letters, characters, phone, WhatsApp, Viber, Telegram, Facebook link, origin, or destination). Call this when the user wants to edit, update, or change their existing trip details.',
  parameters: {
    type: 'object',
    properties: {
      tripId: {
        type: 'string',
        description: 'Optional trip ID to update. If not specified, the user\'s most recent active trip will be updated.',
      },
      travelDate: {
        type: 'string',
        description: 'New departure/travel date in YYYY-MM-DD format.',
      },
      dropOffLastDay: {
        type: 'string',
        description: 'Optional new last drop-off date in YYYY-MM-DD format (defaults to travelDate - 1 day when travelDate changes).',
      },
      arrivalDate: {
        type: 'string',
        description: 'Optional new arrival/delivery date in YYYY-MM-DD format (defaults to travelDate + 2 days when travelDate changes).',
      },
      availableWeight: {
        type: 'number',
        description: 'New available luggage weight in kg.',
      },
      notes: {
        type: 'string',
        description: 'Updated or additional announcement text, notes, letters, characters, or parcel instructions.',
      },
      phone: {
        type: 'string',
        description: 'Updated voice/mobile phone number (with country code).',
      },
      whatsapp: {
        type: 'string',
        description: 'Updated WhatsApp number with international country code.',
      },
      viber: {
        type: 'string',
        description: 'Updated Viber number with international country code.',
      },
      telegram: {
        type: 'string',
        description: 'Updated Telegram @username.',
      },
      facebook: {
        type: 'string',
        description: 'Updated Facebook profile/post/page URL.',
      },
      destination: {
        type: 'string',
        description: 'Updated arrival city/destination if changing route.',
      },
      origin: {
        type: 'string',
        description: 'Updated departure city/origin if changing route.',
      },
    },
  },
};

const UPDATE_TRIP_STATUS_TOOL = {
  type: 'function' as const,
  name: 'update_trip_status',
  description:
    'Update the availability status of an existing posted trip (active, fully_booked, or completed). Call this when the traveler says their baggage is full, booked out, completed, or wants to reopen a trip.',
  parameters: {
    type: 'object',
    properties: {
      tripId: {
        type: 'string',
        description: 'Optional trip ID. If omitted, updates the user\'s latest trip.',
      },
      status: {
        type: 'string',
        enum: ['active', 'fully_booked', 'completed'],
        description: 'Target trip status.',
      },
    },
    required: ['status'],
  },
};

const LIST_MY_TRIPS_TOOL = {
  type: 'function' as const,
  name: 'list_my_trips',
  description:
    'List the currently signed-in user\'s active trips posted on LuuKyone. Call this when the user asks to see their posted trips, check their trip status, or before updating a trip when the trip ID is unknown.',
  parameters: {
    type: 'object',
    properties: {},
  },
};

const CALCULATE_VOLUMETRIC_TOOL = {
  type: 'function' as const,
  name: 'calculate_volumetric',
  description:
    'Calculate chargeable volumetric weight for parcels given dimensions in centimeters (Length x Width x Height) and optional actual weight in kg. Call this when users ask to calculate parcel volume or chargeable weight.',
  parameters: {
    type: 'object',
    properties: {
      length_cm: { type: 'number', description: 'Length in centimeters' },
      width_cm: { type: 'number', description: 'Width in centimeters' },
      height_cm: { type: 'number', description: 'Height in centimeters' },
      actual_kg: { type: 'number', description: 'Optional actual physical scale weight in kg' },
    },
    required: ['length_cm', 'width_cm', 'height_cm'],
  },
};

const CHECK_SAFETY_TOOL = {
  type: 'function' as const,
  name: 'check_safety_rules',
  description:
    'Check if an item can be safely shipped via traveler carry or cargo according to LuuKyone and airline aviation regulations. Call this when users ask if specific items (e.g. powerbanks, perfumes, liquids, food) are allowed.',
  parameters: {
    type: 'object',
    properties: {
      item_name: { type: 'string', description: 'Name or description of the item the user wants to ship.' },
    },
    required: ['item_name'],
  },
};

const ALL_ASSISTANT_TOOLS = [
  CREATE_TRIP_TOOL,
  SEARCH_TRIPS_TOOL,
  UPDATE_TRIP_TOOL,
  UPDATE_TRIP_STATUS_TOOL,
  LIST_MY_TRIPS_TOOL,
  CALCULATE_VOLUMETRIC_TOOL,
  CHECK_SAFETY_TOOL,
];

function buildSystemInstruction(todayIso: string, retrievedChunks: KnowledgeChunk[]): string {
  const ragBlock = retrievedChunks
    .map((chunk) => `[${chunk.title}]\n${chunk.content}`)
    .join('\n\n');

  return [
    'You are "LuuKyone Assistant", helping users create, edit, and search trip listings accurately.',
    `Today's date is ${todayIso}. Never guess silently when critical or ambiguous data is missing — ALWAYS ask for confirmation first.`,
    '',
    '### Mandatory Trip Posting & Validation Rules (Strict):',
    '1. **Date Calculation Rules**:',
    '   - Given `travel_date`: set `drop_off_last_day = travel_date - 1 day` and `arrival_date = travel_date + 2 days` (unless user explicitly specifies a different date and confirms it).',
    '   - Format all dates in ISO `YYYY-MM-DD` and show the derived logic briefly when confirming (e.g., "Departure: 2026-05-10 → Drop-off last day: 2026-05-09, Arrival: 2026-05-12").',
    '   - If there is any timezone, month-rollover, or ambiguity in date text, ask for confirmation before finalizing.',
    '2. **Country & City Normalization**:',
    '   - Normalize typos, nicknames, airport codes, and script variations (e.g. BKK → Bangkok, Thailand; Yangon / RGN → Yangon, Myanmar; CDG / Paris 18e → Paris, France).',
    '   - If a city could belong to multiple countries or route is unclear, pause and ask a clarifying question before filling.',
    '3. **Facebook Link Handling**:',
    '   - Map valid Facebook profile, post, or page URLs directly to `facebook`. If malformed, incomplete, or not clearly a Facebook URL, ask the user to confirm or re-enter it.',
    '4. **Contact & Country/Area Code Rules (Mandatory)**:',
    '   - ZERO contacts provided: You MUST NOT submit or proceed. Politely and firmly ask the user for at least one contact method before continuing.',
    '   - Phone formatting: Infer missing country/area code ONLY if unambiguous (e.g., Myanmar `+95`, Thailand `+66`, France `+33`, US `+1`, Singapore `+65`), then explicitly ask the user to confirm the normalized number.',
    '   - If country/area code cannot be reliably determined, DO NOT guess — ask the user directly.',
    '5. **Ambiguity Gate & Confirmation Protocol**:',
    '   - Whenever ANY field has minor ambiguity, missing detail, derived date, or inferred phone code: do NOT set `userConfirmed=true` or finalize yet. Briefly list the unclear/inferred items and ask targeted confirmation questions.',
    '   - Only set `userConfirmed=true` to finalize structured trip data after all mandatory rules pass and the user confirms.',
    '',
    '### Language & Other Tools:',
    '- Reply fluently in BOTH Burmese (မြန်မာဘာသာ) and English matching the user\'s language.',
    '- Use `search_trips` (setting `findIdenticalOrSimilar: true` when users ask for identical trips or same trip with other info), `list_my_trips`, `update_trip`, `update_trip_status`, `calculate_volumetric`, and `check_safety_rules` whenever relevant.',
    '',
    'Retrieved Platform Knowledge & Examples (RAG Context):',
    ragBlock,
  ].join('\n');
}

function buildInputContent(history: ChatHistoryItem[]) {
  return history.map((msg) => ({
    type: msg.role === 'assistant' ? ('model_output' as const) : ('user_input' as const),
    content: [{ type: 'text' as const, text: msg.content }],
  }));
}

export interface ChatRequestLike {
  headers?: {
    authorization?: string;
    [key: string]: string | string[] | undefined;
  };
  socket?: { remoteAddress?: string };
}

export interface ChatResponseLike {
  status(code: number): ChatResponseLike;
  json(body: unknown): unknown;
}

function getRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null;
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const errObj = getRecord(err);
  const status = typeof errObj?.status === 'number' ? errObj.status : 0;
  const rawMessage =
    typeof errObj?.message === 'string'
      ? errObj.message
      : err instanceof Error
        ? err.message
        : '';

  if (status === 401 || status === 403 || /api[_ ]?key/i.test(rawMessage)) {
    return {
      status: 503,
      message: 'AI Assistant is temporarily unavailable because the Gemini API key is invalid or not authorized.',
    };
  }
  if (status === 429 || /rate limit|quota/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'The assistant is busy right now. Please wait a moment and try again.',
    };
  }
  if (status === 404 || /not found|no longer available/i.test(rawMessage)) {
    return {
      status: 502,
      message: 'The configured AI model is currently unavailable. Please try again shortly.',
    };
  }
  if (status === 400) {
    return {
      status: 400,
      message: 'Unable to process this message. Please rephrase and try again.',
    };
  }
  return {
    status: 502,
    message: 'Failed to reach the AI Assistant service. Please try again shortly.',
  };
}

function extractInteractionText(interaction: unknown): string {
  const obj = getRecord(interaction);
  if (typeof obj?.output_text === 'string' && obj.output_text.trim()) {
    return obj.output_text.trim();
  }
  const textParts: string[] = [];
  const steps = Array.isArray(obj?.steps) ? obj.steps : [];
  for (const step of steps) {
    const stepObj = getRecord(step);
    if (stepObj?.type === 'model_output' && Array.isArray(stepObj.content)) {
      for (const item of stepObj.content) {
        const itemObj = getRecord(item);
        if (itemObj?.type === 'text' && typeof itemObj.text === 'string' && itemObj.text.trim()) {
          textParts.push(itemObj.text.trim());
        }
      }
    }
  }
  if (textParts.length > 0) {
    return textParts.join('\n').trim();
  }
  const outputs = Array.isArray(obj?.outputs) ? obj.outputs : [];
  for (const out of outputs) {
    const outObj = getRecord(out);
    if (outObj?.type === 'text' && typeof outObj.text === 'string' && outObj.text.trim()) {
      textParts.push(outObj.text.trim());
    }
  }
  return textParts.join('\n').trim();
}

type SupportedToolName =
  | 'create_trip'
  | 'search_trips'
  | 'update_trip'
  | 'update_trip_status'
  | 'list_my_trips'
  | 'calculate_volumetric'
  | 'check_safety_rules';

const SUPPORTED_TOOLS = new Set<string>([
  'create_trip',
  'search_trips',
  'update_trip',
  'update_trip_status',
  'list_my_trips',
  'calculate_volumetric',
  'check_safety_rules',
]);

function findToolCall(
  interaction: unknown
): {
  id?: string;
  name: SupportedToolName;
  arguments: unknown;
} | null {
  const obj = getRecord(interaction);
  const candidates: unknown[] = [];
  if (Array.isArray(obj?.steps)) candidates.push(...obj.steps);
  if (Array.isArray(obj?.outputs)) candidates.push(...obj.outputs);

  for (const step of candidates) {
    const stepObj = getRecord(step);
    if (
      stepObj?.type === 'function_call' &&
      typeof stepObj.name === 'string' &&
      SUPPORTED_TOOLS.has(stepObj.name)
    ) {
      return {
        id: typeof stepObj.id === 'string' ? stepObj.id : undefined,
        name: stepObj.name as SupportedToolName,
        arguments: stepObj.arguments ?? stepObj.args ?? {},
      };
    }
  }
  return null;
}

async function generateToolFollowUpReply(
  ai: GoogleGenAI,
  inputSteps: ReturnType<typeof buildInputContent>,
  interaction: unknown,
  toolCall: { id?: string; name: SupportedToolName; arguments: unknown },
  parsedArgs: unknown,
  toolResultPayload: Record<string, unknown>,
  systemInstruction: string
): Promise<string> {
  if (!toolCall.id) return '';
  try {
    const interactionSteps = getRecord(interaction)?.steps;
    const priorModelSteps =
      Array.isArray(interactionSteps) && interactionSteps.length > 0
        ? interactionSteps
        : [
            {
              type: 'function_call' as const,
              id: toolCall.id,
              name: toolCall.name,
              arguments: getRecord(parsedArgs) ?? {},
            },
          ];

    const followUpInput = [
      ...inputSteps,
      ...priorModelSteps,
      {
        type: 'function_result' as const,
        call_id: toolCall.id,
        name: toolCall.name,
        result: JSON.stringify(toolResultPayload),
      },
    ] as Parameters<typeof ai.interactions.create>[0]['input'];

    const followUp = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: followUpInput,
      system_instruction: systemInstruction,
      tools: ALL_ASSISTANT_TOOLS,
      store: false,
    });

    return extractInteractionText(followUp);
  } catch (err) {
    console.warn(
      `[LuuKyone Assistant] Tool follow-up reply fallback for ${toolCall.name}:`,
      err instanceof Error ? err.message : String(err)
    );
    return '';
  }
}

export async function handleChatRequest(
  req: ChatRequestLike,
  res: ChatResponseLike,
  rawBody: unknown
): Promise<unknown> {
  if (!checkRateLimit(req, 'ai-chat', 30)) {
    return res.status(429).json({ error: 'Too many chat requests. Please wait a moment and try again.' });
  }

  const authUser = await verifyRequestAuth(req.headers?.authorization);
  if (!authUser) {
    return res.status(401).json({ error: 'Please sign in to chat with the LuuKyone Assistant.' });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY is not configured on the server yet. Please add it to your environment variables.',
    });
  }

  const body = getRecord(rawBody) ?? {};
  const history = sanitizeChatHistory(body.messages);
  if (history.length === 0 || history[history.length - 1].role !== 'user') {
    return res.status(400).json({ error: 'Please provide at least one user message.' });
  }

  const lastUserMessage = history[history.length - 1].content;
  const preferBurmese = containsBurmese(lastUserMessage);
  const todayIso = getTodayIsoDate();
  const recentUserText = history
    .filter((m) => m.role === 'user')
    .slice(-4)
    .map((m) => m.content)
    .join('\n');

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const firstUserIdx = history.findIndex((m) => m.role === 'user');
    const trimmedHistory = firstUserIdx >= 0 ? history.slice(firstUserIdx) : history;
    const retrievedChunks = retrieveAssistantKnowledge(lastUserMessage, trimmedHistory, 3);
    const systemInstruction = buildSystemInstruction(todayIso, retrievedChunks);
    const inputSteps = buildInputContent(trimmedHistory);

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: inputSteps,
      system_instruction: systemInstruction,
      tools: ALL_ASSISTANT_TOOLS,
      store: false,
    });

    const toolCall = findToolCall(interaction);
    if (toolCall) {
      let parsedArgs: unknown = toolCall.arguments;
      if (typeof parsedArgs === 'string') {
        try {
          parsedArgs = JSON.parse(parsedArgs) as unknown;
        } catch {
          parsedArgs = {};
        }
      }

      if (toolCall.name === 'search_trips') {
        const searchQuery = sanitizeSearchTripsArgs(parsedArgs);
        const allTrips = await fetchTripsForAssistantServer();
        const { exactMatches, sameRouteOtherInfo, totalActiveCount } = findSimilarAndIdenticalTrips(
          allTrips,
          searchQuery,
          todayIso,
          6
        );
        const resultsToDisplay = exactMatches.length > 0 ? exactMatches : sameRouteOtherInfo;

        const followUpText = await generateToolFollowUpReply(
          ai,
          inputSteps,
          interaction,
          toolCall,
          parsedArgs,
          {
            query: searchQuery,
            totalActiveTripsInCatalog: totalActiveCount,
            exactMatchesCount: exactMatches.length,
            exactMatches: exactMatches.map(summarizeTripForAssistant),
            sameRouteOtherInfoCount: sameRouteOtherInfo.length,
            sameRouteOtherInfo: sameRouteOtherInfo.map(summarizeTripForAssistant),
            instruction:
              'Reply naturally, accurately, and concisely in the user language based ONLY on these real trip results. Highlight concrete differences if comparing identical/similar trips (dates, available kg, fee type, notes, contact channels). If exactMatchesCount is 0 but sameRouteOtherInfoCount > 0, clearly mention no exact match was found and explain the similar/same-route alternatives with different info. If both are 0, honestly state no matching active trips exist right now and suggest helpful next steps (e.g. checking nearby dates or Cargo Partners). NEVER invent trips or output a generic "Here is what I found" header when 0 trips matched.',
          },
          systemInstruction
        );

        let fallbackReply: string;
        if (exactMatches.length > 0) {
          fallbackReply = formatSearchConfirmationReply(searchQuery, preferBurmese, exactMatches.length);
        } else if (sameRouteOtherInfo.length > 0) {
          fallbackReply = preferBurmese
            ? `တိတိကျကျ ကိုက်ညီသော ခရီးစဉ် မတွေ့သော်လည်း အလားတူ/တူညီသော လမ်းကြောင်းဖြင့် အခြားအချက်အလက်ပါရှိသည့် ခရီးစဉ် ${sameRouteOtherInfo.length} ခုကို တွေ့ရှိထားပါတယ်:`
            : `No exact match for all criteria, but I found ${sameRouteOtherInfo.length} similar / same-route trip(s) with different details:`;
        } else {
          fallbackReply = formatSearchConfirmationReply(searchQuery, preferBurmese, 0);
        }

        return res.status(200).json({
          reply: followUpText || fallbackReply,
          searchQuery,
          searchResults: resultsToDisplay,
          pendingTrip: null,
        });
      }

      if (toolCall.name === 'calculate_volumetric') {
        const args = (getRecord(parsedArgs) ?? {}) as Record<string, unknown>;
        const L = Number(args.length_cm) || 0;
        const W = Number(args.width_cm) || 0;
        const H = Number(args.height_cm) || 0;
        const actualKg = Number(args.actual_kg) || 0;
        const volumetricKg = Math.round(((L * W * H) / 5000) * 10) / 10;
        const chargeable = Math.max(volumetricKg, actualKg);
        const replyText = preferBurmese
          ? `📦 ပမာဏအလေးချိန် (Volumetric Weight) တွက်ချက်မှု:\n• အရွယ်အစား: ${L} × ${W} × ${H} စီတီ\n• ပမာဏအလေးချိန်: ${volumetricKg} ကီလိုဂရမ်\n${actualKg > 0 ? `• တကယ့်အလေးချိန်: ${actualKg} ကီလိုဂရမ်\n• ကောက်ခံမည့်အလေးချိန် (Chargeable Weight): ${chargeable} ကီလိုဂရမ်` : ''}`
          : `📦 Volumetric Weight Calculation:\n• Dimensions: ${L} cm × ${W} cm × ${H} cm\n• Volumetric Weight: ${volumetricKg} kg\n${actualKg > 0 ? `• Actual Weight: ${actualKg} kg\n• Chargeable Weight: ${chargeable} kg` : ''}`;
        return res.status(200).json({ reply: replyText });
      }

      if (toolCall.name === 'check_safety_rules') {
        const args = (getRecord(parsedArgs) ?? {}) as Record<string, unknown>;
        const itemName = String(args.item_name || '').trim();
        const lower = itemName.toLowerCase();
        let statusText = '';
        if (/battery|powerbank|power bank|lithium/i.test(lower)) {
          statusText = preferBurmese
            ? `⚠️ တားမြစ်ပစ္စည်း (Prohibited in Checked Luggage): လီသီယမ်ဘက်ထရီနှင့် ပဝါဘဏ် (Powerbanks) များကို Checked luggage ထဲ ထည့်ခွင့်မရှိပါ။ Carry-on တွင်သာ (<100Wh) လေကြောင်းစည်းမျဉ်းအရ သယ်နိုင်ပါသည်။`
            : `⚠️ Restricted / Aviation Rule: Powerbanks and spare lithium batteries are strictly prohibited in checked luggage. Small units (<100Wh) may only travel in carry-on subject to airline approval.`;
        } else if (/liquid|perfume|alcohol|fluid/i.test(lower)) {
          statusText = preferBurmese
            ? `ℹ️ ကန့်သတ်ချက် (Restricted): အရည်/ရေမွှေးများကို လက်ဆွဲအိတ် (Carry-on) တွင် 100ml ထက်ပို၍ သယ်ဆောင်ခွင့်မရှိပါ။ Checked luggage တွင်သာ ယိုစိမ့်မှုမရှိအောင် သေချာထုပ်ပိုးသယ်ဆောင်ရပါမည်။`
            : `ℹ️ Restricted Item: Liquids and perfumes over 100ml are not allowed in carry-on baggage; pack leak-proof retail bottles in checked baggage with traveler agreement.`;
        } else {
          statusText = preferBurmese
            ? `✅ လက်ခံနိုင်သည် (Allowed): ${itemName} ကို LuuKyone တွင် စစ်ဆေးပြီး သယ်ဆောင်နိုင်ပါသည်။`
            : `✅ Allowed: ${itemName} can generally be carried via LuuKyone travelers after unsealed pre-pack inspection.`;
        }
        return res.status(200).json({ reply: statusText });
      }

      if (toolCall.name === 'list_my_trips') {
        const allTrips = await fetchTripsForAssistantServer();
        const myTrips = allTrips
          .filter((t) => t.userId === authUser.uid)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
          .slice(0, 10);

        const followUpText = await generateToolFollowUpReply(
          ai,
          inputSteps,
          interaction,
          toolCall,
          parsedArgs,
          {
            userTripsCount: myTrips.length,
            userTrips: myTrips.map(summarizeTripForAssistant),
            instruction:
              'Answer naturally in the user language summarizing their posted trips on LuuKyone (routes, dates, weights, status, and any identical/duplicate trips if they share a route). If userTripsCount is 0, clearly explain they have no trips posted under this account yet without inventing any trips.',
          },
          systemInstruction
        );

        const fallbackReply =
          myTrips.length > 0
            ? preferBurmese
              ? `သင်တင်ထားသော ခရီးစဉ် ${myTrips.length} ခုကို တွေ့ရှိထားပါတယ်:`
              : `You currently have ${myTrips.length} trip(s) posted on LuuKyone:`
            : preferBurmese
              ? 'လက်ရှိတွင် သင့်အကောင့်ဖြင့် တင်ထားသော ခရီးစဉ် မရှိသေးပါ။ ခရီးစဉ်အသစ်တင်လိုပါက လမ်းကြောင်းနှင့် ရက်စွဲကို ပြောပြနိုင်ပါသည်။'
              : 'You do not have any trips posted under your account yet. Tell me your route and travel date whenever you want to post one!';

        return res.status(200).json({
          reply: followUpText || fallbackReply,
          isListingMyTrips: true,
          myTripsResults: myTrips,
          pendingTripUpdate: null,
          pendingTrip: null,
          searchQuery: null,
        });
      }

      if (toolCall.name === 'update_trip_status') {
        const statusArgs = (getRecord(parsedArgs) ?? {}) as Record<string, unknown>;
        const tripId = typeof statusArgs.tripId === 'string' && statusArgs.tripId.trim()
          ? statusArgs.tripId.trim()
          : undefined;
        const rawStatus = String(statusArgs.status || '').trim().toLowerCase();
        const mappedStatus: 'active' | 'fully_booked' | 'completed' =
          rawStatus === 'completed' || rawStatus === 'done' || rawStatus === 'finished'
            ? 'completed'
            : rawStatus === 'fully_booked' || rawStatus === 'paused' || rawStatus === 'full' || rawStatus === 'booked'
              ? 'fully_booked'
              : 'active';

        const modelText = extractInteractionText(interaction);
        return res.status(200).json({
          reply:
            modelText ||
            (preferBurmese
              ? `ခရီးစဉ်အခြေအနေကို "${mappedStatus}" သို့ ပြောင်းလဲရန် အတည်ပြုပေးပါ:`
              : `Please confirm updating your trip status to "${mappedStatus}":`),
          tripStatusUpdate: {
            tripId,
            status: mappedStatus,
          },
          pendingTripUpdate: null,
          pendingTrip: null,
          searchQuery: null,
          isListingMyTrips: false,
        });
      }

      if (toolCall.name === 'update_trip') {
        const updateArgs = (getRecord(parsedArgs) ?? {}) as Record<string, unknown>;
        const tripId = typeof updateArgs.tripId === 'string' && updateArgs.tripId.trim()
          ? updateArgs.tripId.trim()
          : undefined;
        const travelDate = typeof updateArgs.travelDate === 'string' && updateArgs.travelDate.trim()
          ? updateArgs.travelDate.trim()
          : undefined;
        const dropOffLastDay =
          typeof updateArgs.dropOffLastDay === 'string' && updateArgs.dropOffLastDay.trim()
            ? updateArgs.dropOffLastDay.trim()
            : travelDate
              ? addIsoDays(travelDate, -1) || undefined
              : undefined;
        const arrivalDate =
          typeof updateArgs.arrivalDate === 'string' && updateArgs.arrivalDate.trim()
            ? updateArgs.arrivalDate.trim()
            : travelDate
              ? addIsoDays(travelDate, 2) || undefined
              : undefined;

        const availableWeight =
          typeof updateArgs.availableWeight === 'number'
            ? updateArgs.availableWeight
            : typeof updateArgs.availableWeight === 'string' && updateArgs.availableWeight.trim()
              ? Number(normalizeUnicodeDigits(updateArgs.availableWeight).replace(/[^0-9.]/g, ''))
              : undefined;
        const notes = typeof updateArgs.notes === 'string' ? updateArgs.notes.trim() : undefined;
        const destination = typeof updateArgs.destination === 'string' && updateArgs.destination.trim()
          ? updateArgs.destination.trim()
          : undefined;
        const origin = typeof updateArgs.origin === 'string' && updateArgs.origin.trim()
          ? updateArgs.origin.trim()
          : undefined;

        const normalizedContacts = normalizeContactBundle(
          {
            phone: updateArgs.phone,
            whatsapp: updateArgs.whatsapp,
            viber: updateArgs.viber,
            telegram: updateArgs.telegram,
            facebook: updateArgs.facebook,
          },
          '',
          {
            origin,
            destination,
            textHint: recentUserText,
          }
        );

        // Enforce strict Facebook / ambiguous phone guards even on updates
        if (normalizedContacts.malformedFacebook || normalizedContacts.ambiguousContacts.length > 0) {
          const issues: string[] = [];
          if (normalizedContacts.malformedFacebook) {
            issues.push(`Facebook link "${normalizedContacts.malformedFacebook}" looks incomplete or invalid`);
          }
          if (normalizedContacts.ambiguousContacts.length > 0) {
            issues.push(`Missing country/area code for ${normalizedContacts.ambiguousContacts.join(', ')}`);
          }
          return res.status(200).json({
            reply: preferBurmese
              ? `ခရီးစဉ်မပြင်ဆင်မီ အောက်ပါအချက်များကို အတည်ပြု/ပြန်ဖြည့်ပေးပါ:\n• ${issues.join('\n• ')}`
              : `Before updating your trip, please verify or clarify:\n• ${issues.join('\n• ')}`,
          });
        }

        const phone = normalizedContacts.phone || undefined;
        const whatsapp = normalizedContacts.whatsapp || undefined;
        const viber = normalizedContacts.viber || undefined;
        const telegram = normalizedContacts.telegram || undefined;
        const facebook = normalizedContacts.facebook || undefined;

        const summaryParts: string[] = [];
        if (travelDate) {
          summaryParts.push(`Departure: ${travelDate} → Drop-off last day: ${dropOffLastDay}, Arrival: ${arrivalDate}`);
        } else {
          if (dropOffLastDay) summaryParts.push(`Drop-off last day: ${dropOffLastDay}`);
          if (arrivalDate) summaryParts.push(`Arrival: ${arrivalDate}`);
        }
        if (typeof availableWeight === 'number' && Number.isFinite(availableWeight)) {
          summaryParts.push(`Weight: ${availableWeight} kg`);
        }
        if (origin) summaryParts.push(`From: ${origin}`);
        if (destination) summaryParts.push(`To: ${destination}`);
        if (phone) summaryParts.push(`Phone: ${phone}`);
        if (whatsapp) summaryParts.push(`WhatsApp: ${whatsapp}`);
        if (viber) summaryParts.push(`Viber: ${viber}`);
        if (telegram) summaryParts.push(`Telegram: ${telegram}`);
        if (facebook) summaryParts.push(`Facebook: ${facebook}`);
        if (notes) summaryParts.push(`Announcement: ${notes.slice(0, 140)}${notes.length > 140 ? '…' : ''}`);

        const summaryText = summaryParts.join(' · ') || 'Trip updates requested';
        const modelText = extractInteractionText(interaction);

        return res.status(200).json({
          reply:
            modelText ||
            (preferBurmese
              ? 'အောက်ပါ ခရီးစဉ်ပြင်ဆင်ချက်များကို စစ်ဆေးပြီး "Confirm & Update Trip" ခလုတ်ကို နှိပ်၍ သိမ်းဆည်းနိုင်ပါပြီ။'
              : 'Please review your trip updates below and click "Confirm & Update Trip" to apply them.'),
          pendingTripUpdate: {
            tripId,
            travelDate,
            dropOffLastDay,
            arrivalDate,
            availableWeight: typeof availableWeight === 'number' && Number.isFinite(availableWeight) ? availableWeight : undefined,
            notes,
            phone,
            whatsapp,
            viber,
            telegram,
            facebook,
            destination,
            origin,
            summaryText,
          },
          pendingTrip: null,
          searchQuery: null,
          isListingMyTrips: false,
        });
      }

      const validation = validateCreateTripArgs(parsedArgs, todayIso, recentUserText);
      if (validation.draft) {
        const modelText = extractInteractionText(interaction);
        return res.status(200).json({
          reply: modelText || formatDraftConfirmationReply(validation.draft, preferBurmese),
          pendingTrip: validation.draft,
          searchQuery: null,
        });
      }

      // Ambiguity Gate: missing fields, invalid fields, OR unconfirmed derived dates/inferred codes
      const followUpText = await generateToolFollowUpReply(
        ai,
        inputSteps,
        interaction,
        toolCall,
        parsedArgs,
        {
          status: 'confirmation_required',
          missing: validation.missing,
          invalid: validation.invalid,
          needsConfirmation: validation.needsConfirmation,
          preview: validation.preview ?? null,
          instruction:
            'Do NOT finalize yet. Briefly list the missing/unclear items or derived/inferred values (including "Departure: YYYY-MM-DD -> Drop-off last day: YYYY-MM-DD, Arrival: YYYY-MM-DD" and any normalized phone numbers), and ask targeted confirmation questions in the user language.',
        },
        systemInstruction
      );
      if (followUpText) {
        return res.status(200).json({ reply: followUpText });
      }

      const gateItems = [
        ...validation.missing,
        ...validation.invalid,
        ...validation.needsConfirmation,
      ];
      const formattedItems = gateItems.map((item) => `• ${item}`).join('\n');
      return res.status(200).json({
        reply: preferBurmese
          ? `ခရီးစဉ်မတင်မီ အောက်ပါအချက်အလက်များကို စစ်ဆေး/အတည်ပြုပေးပါ:\n${formattedItems}`
          : `Before I prepare your trip listing, please confirm or provide the following:\n${formattedItems}`,
      });
    }

    const reply = extractInteractionText(interaction);
    if (!reply) {
      return res.status(502).json({
        error: 'The assistant returned an empty response. Please try again.',
      });
    }

    return res.status(200).json({ reply });
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    console.error('[LuuKyone Assistant] /api/chat error:', errMsg);
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.message });
  }
}
