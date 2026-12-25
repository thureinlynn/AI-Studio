import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, verifyRequestAuth } from './security.ts';
import { retrieveAssistantKnowledge, type KnowledgeChunk } from './assistantKnowledge.ts';
import {
  containsBurmese,
  formatDraftConfirmationReply,
  formatSearchConfirmationReply,
  getTodayIsoDate,
  normalizeContactBundle,
  normalizeUnicodeDigits,
  sanitizeChatHistory,
  sanitizeSearchTripsArgs,
  validateCreateTripArgs,
  type ChatHistoryItem,
} from '../src/utils/chatAssistantUtils.ts';

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

const CREATE_TRIP_TOOL = {
  type: 'function' as const,
  name: 'create_trip',
  description:
    'Prepare a LuuKyone traveler luggage-sharing trip listing for user confirmation. Call this ONLY when the user wants to post a trip and has provided origin, destination, travelDate (YYYY-MM-DD), availableWeight (kg), and notes (announcement / Burmese text paragraphs). If any required detail is missing, ask the user politely before calling this tool.',
  parameters: {
    type: 'object',
    properties: {
      origin: {
        type: 'string',
        description: 'Departure city and optionally country, e.g. "Bangkok, Thailand" or "Yangon, Myanmar".',
      },
      destination: {
        type: 'string',
        description: 'Arrival city and optionally country, e.g. "Yangon, Myanmar" or "Singapore".',
      },
      travelDate: {
        type: 'string',
        description: 'Travel or drop-off date in YYYY-MM-DD format. Must be today or a future date.',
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
        description: 'Voice/mobile phone number with international country code if identifiable (e.g. +959..., +668...).',
      },
      whatsapp: {
        type: 'string',
        description: 'WhatsApp number formatted with international country dial code (e.g. +66812345678, +959791234567, +6591234567).',
      },
      viber: {
        type: 'string',
        description: 'Viber number formatted with international country dial code (e.g. +959791234567, +66812345678).',
      },
      telegram: {
        type: 'string',
        description: 'Telegram @username or t.me link.',
      },
      facebook: {
        type: 'string',
        description: 'Facebook profile link, page URL, or username/handle (e.g. https://facebook.com/username).',
      },
    },
    required: ['origin', 'destination', 'travelDate', 'availableWeight', 'notes'],
  },
};

const SEARCH_TRIPS_TOOL = {
  type: 'function' as const,
  name: 'search_trips',
  description:
    'Search existing active traveler luggage-sharing trips in the LuuKyone Firestore database. Call this whenever a user asks to find, check, browse, or search for existing trips or travelers (even if only origin, destination, or neither is provided).',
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
    },
  },
};

const UPDATE_TRIP_TOOL = {
  type: 'function' as const,
  name: 'update_trip',
  description:
    'Update an existing traveler trip (change travelDate, availableWeight, announcement/notes info, letters, characters, phone, WhatsApp, Viber, Telegram, Facebook link, origin, or destination). Call this when the user wants to edit, update, or change their existing trip details.',
  parameters: {
    type: 'object',
    properties: {
      tripId: {
        type: 'string',
        description: 'Optional trip ID to update. If not specified, the user\'s most recent active trip will be updated.',
      },
      travelDate: {
        type: 'string',
        description: 'New travel or drop-off date in YYYY-MM-DD format.',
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
        description: 'Updated Facebook profile URL or handle.',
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
    'You are "LuuKyone Assistant", a smart, domain-specialized AI logistics and travel assistant for LuuKyone.',
    `Today's date is ${todayIso}. Convert relative dates like "tomorrow" or "next Friday" into exact YYYY-MM-DD dates.`,
    '',
    'Language & Style:',
    '- Fluent in BOTH natural Burmese (မြန်မာဘာသာ) and English. Always match the user\'s language cleanly.',
    '- Be concise, accurate, structured, and helpful on mobile screens.',
    '',
    'Core Tool Workflows:',
    '- **Search Trips (`search_trips`)**: Always call `search_trips` when the user asks to find/browse/check travelers or routes (translate Burmese city/country names to English).',
    '- **Post Trip (`create_trip`)**: Extract `origin`, `destination`, `travelDate` (YYYY-MM-DD), `availableWeight` (kg), verbatim Burmese/English `notes` (trip announcement), and contact channels (`phone`, `whatsapp`, `viber`, `telegram`, `facebook`).',
    '  • Identify which number belongs to Voice Phone vs WhatsApp vs Viber, normalize numbers with international country/area codes (`+95`, `+66`, `+65`, `+60`, `+81`, `+82`, `+1`, `+44`, etc. — strip leading `0` after country code), and put Facebook profile URLs/handles into `facebook`.',
    '- **Edit Trip (`update_trip` / `update_trip_status` / `list_my_trips`)**: Call `update_trip` when changing dates, weight, route, announcement notes, letters/characters, or any contact channel (`phone`, `whatsapp`, `viber`, `telegram`, `facebook`). Call `update_trip_status` when marking full/completed/active.',
    '- Never claim a create/update action is already published before the user clicks the Confirm button on the preview card.',
    '',
    'Retrieved Platform Knowledge & Extraction Examples (RAG Context):',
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
        const modelText = extractInteractionText(interaction);
        return res.status(200).json({
          reply: modelText || formatSearchConfirmationReply(searchQuery, preferBurmese),
          searchQuery,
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
        const modelText = extractInteractionText(interaction);
        return res.status(200).json({
          reply:
            modelText ||
            (preferBurmese
              ? 'သင်၏ လက်ရှိ ခရီးစဉ်များကို ရှာဖွေပေးထားပါတယ်:'
              : 'Here are your active trips on LuuKyone:'),
          isListingMyTrips: true,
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

        // Normalize contact updates with smart country-code detection; preserve empty unless user specifically mentioned them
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

        const phone = normalizedContacts.phone || undefined;
        const whatsapp = normalizedContacts.whatsapp || undefined;
        const viber = normalizedContacts.viber || undefined;
        const telegram = normalizedContacts.telegram || undefined;
        const facebook = normalizedContacts.facebook || undefined;

        const summaryParts: string[] = [];
        if (travelDate) summaryParts.push(`Date: ${travelDate}`);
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

      // Incomplete or invalid create_trip fields: ask Gemini to request the missing info naturally
      if (toolCall.id) {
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
            result: JSON.stringify({
              status: 'incomplete',
              missing: validation.missing,
              invalid: validation.invalid,
              instruction: 'Politely ask the user for these missing or invalid fields in the same language they used.',
            }),
          },
        ] as Parameters<typeof ai.interactions.create>[0]['input'];

        const followUp = await ai.interactions.create({
          model: GEMINI_MODEL,
          input: followUpInput,
          system_instruction: systemInstruction,
          tools: ALL_ASSISTANT_TOOLS,
          store: false,
        });

        const followUpText = extractInteractionText(followUp);
        if (followUpText) {
          return res.status(200).json({ reply: followUpText });
        }
      }

      const missingList = [...validation.missing, ...validation.invalid].join(', ');
      return res.status(200).json({
        reply: preferBurmese
          ? `ခရီးစဉ်တင်နိုင်ရန် အောက်ပါအချက်အလက်များကို ထပ်မံပြောပြပေးပါခင်ဗျာ: ${missingList}`
          : `To prepare your trip listing, could you please share or correct: ${missingList}?`,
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
