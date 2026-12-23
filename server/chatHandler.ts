import { GoogleGenAI } from '@google/genai';
import { checkRateLimit, verifyRequestAuth } from './security.ts';
import {
  containsBurmese,
  formatDraftConfirmationReply,
  formatSearchConfirmationReply,
  getTodayIsoDate,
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
        description: 'Departure city and optionally country, e.g. "Bangkok, Thailand" or "Yangon".',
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
        description: 'Trip announcement / description. Copy Myanmar text paragraphs or trip details provided by the user directly into this field.',
      },
      phone: {
        type: 'string',
        description: 'General phone number or mobile number mentioned by the user for contact.',
      },
      whatsapp: {
        type: 'string',
        description: 'WhatsApp number or contact explicitly labeled or used for WhatsApp.',
      },
      viber: {
        type: 'string',
        description: 'Viber number or contact explicitly labeled or used for Viber.',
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

function buildSystemInstruction(todayIso: string): string {
  return [
    'You are "LuuKyone Assistant", the friendly, concise AI assistant for LuuKyone — a traveler-carry and cargo logistics community platform.',
    `Today's date is ${todayIso}. Use this to convert relative dates like "tomorrow" or "next Friday" into exact YYYY-MM-DD dates.`,
    '',
    'Language & tone:',
    '- Speak naturally and warmly in BOTH Burmese (မြန်မာဘာသာ) and English.',
    '- Always reply in the language the user writes in (if they write Burmese, reply in natural polite Burmese; if English, reply in clear English; if mixed, mirror their mix).',
    '- Keep answers concise, practical, and easy to read on mobile.',
    '',
    'What you know about LuuKyone:',
    '- LuuKyone connects travelers who have spare luggage space with senders who need to ship documents, clothes, personal goods, or packaged dry food safely across countries (popular hubs: Yangon, Mandalay, Bangkok, Chiang Mai, Mae Sot, Singapore, Kuala Lumpur, Tokyo, Seoul, London, Dubai, etc.).',
    '- Fee options on trips: Free voluntary carry, Voluntary tip, or Shared baggage cost. Senders and travelers contact each other directly via WhatsApp, Viber, Telegram, Facebook, or phone.',
    '- Cargo Services Directory: Commercial cargo partners are listed alphabetically with branch addresses, freight modes (air/sea/land), service regions, websites, and direct contact details.',
    '- Volumetric Calculator: Users can calculate chargeable volumetric weight for bulky parcels right inside the app.',
    '- Safety Rules & Prohibited Items: Travelers should always inspect unsealed parcels before accepting. Strictly prohibited items include batteries/powerbanks, flammables, illegal substances, weapons, and liquids over 100ml in carry-on.',
    '',
    'Searching trips with the search_trips tool:',
    '- Whenever a user asks to find, check, browse, or search for existing trips or travelers (for example: "Is anyone flying from Bangkok to Yangon?", "Show me trips to Singapore", or "Los Angeles ကနေ မြန်မာသွားမယ့်သူ ရှိလား"), ALWAYS call search_trips instead of saying you cannot access or search the database.',
    '- All parameters (origin, destination, travelDate) are optional. Only include the ones the user actually mentioned, translating Burmese or shorthand city/country names into clean English (e.g., "LA" -> "Los Angeles", "ရန်ကုန်" -> "Yangon", "မြန်မာ" -> "Myanmar").',
    '- Keep your accompanying reply short; the app will display matching Firestore trip cards right underneath your message.',
    '',
    'Posting trips & handling contacts and announcements with the create_trip tool:',
    '- Required details to create a trip draft: origin, destination, travelDate (YYYY-MM-DD, today or future), availableWeight (kg between 0.5 and 200), and notes.',
    '- **Burmese Text Paragraphs & Announcements**: When the user pastes or types Myanmar text paragraphs (e.g. trip details, parcel instructions, pickup rules), copy those paragraphs verbatim or structured into the `notes` (Announcement of the trip) parameter.',
    '- **Phone Numbers & Messaging Apps**: Identify and distinguish contact numbers carefully:',
    '  * **WhatsApp**: Numbers labeled with WhatsApp, WA, or provided with WhatsApp context go to `whatsapp`.',
    '  * **Viber**: Numbers labeled with Viber or provided with Viber context go to `viber`.',
    '  * **Phone**: General mobile numbers, phone numbers, or numbers without specific messenger labels go to `phone` (and can also be assigned to WhatsApp/Viber if the user says the same number is used for both).',
    '- If the user wants to post a trip and ANY of origin, destination, travelDate, or availableWeight is missing or unclear, politely ask for the missing fields in their language.',
    '- Never claim the trip is already published! After calling create_trip, tell the user to review the trip card and click the "Confirm & Post Trip" button to publish it to LuuKyone.',
    '- Do not ask users for passwords, API keys, or sensitive payment credentials.',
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

function findToolCall(interaction: unknown): { id?: string; name: 'create_trip' | 'search_trips'; arguments: unknown } | null {
  const obj = getRecord(interaction);
  const candidates: unknown[] = [];
  if (Array.isArray(obj?.steps)) candidates.push(...obj.steps);
  if (Array.isArray(obj?.outputs)) candidates.push(...obj.outputs);

  for (const step of candidates) {
    const stepObj = getRecord(step);
    if (
      stepObj?.type === 'function_call' &&
      (stepObj?.name === 'create_trip' || stepObj?.name === 'search_trips')
    ) {
      return {
        id: typeof stepObj.id === 'string' ? stepObj.id : undefined,
        name: stepObj.name,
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
    const systemInstruction = buildSystemInstruction(todayIso);
    const inputSteps = buildInputContent(trimmedHistory);

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: inputSteps,
      system_instruction: systemInstruction,
      tools: [CREATE_TRIP_TOOL, SEARCH_TRIPS_TOOL],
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

      const validation = validateCreateTripArgs(parsedArgs, todayIso);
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
          tools: [CREATE_TRIP_TOOL, SEARCH_TRIPS_TOOL],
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
