import OpenAI from "openai";
import { prisma } from "@/lib/db";

export type ProviderKind = "transcription" | "text";

type ProviderEnv = {
  apiKey?: string;
  baseURL?: string;
  model: string;
  apiKeyName: string;
};

type ResolvedProviderConfig = {
  apiKey?: string;
  baseURL?: string;
  model: string;
  apiKeySource: "custom" | "environment" | "missing";
  baseURLSource: "custom" | "environment" | "default";
  modelSource: "custom" | "environment" | "default";
};

const globalForOpenAI = globalThis as unknown as {
  openAIClients?: Map<string, OpenAI>;
};

const DEFAULT_MODELS: Record<ProviderKind, string> = {
  transcription: "gpt-4o-transcribe-diarize",
  text: "chatgpt-5.5"
};

function cleanSetting(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed || undefined;
}

function providerEnv(kind: ProviderKind): ProviderEnv {
  if (kind === "transcription") {
    return {
      apiKey: cleanSetting(process.env.OPENAI_TRANSCRIPTION_API_KEY) || cleanSetting(process.env.OPENAI_API_KEY),
      baseURL: cleanSetting(process.env.OPENAI_TRANSCRIPTION_BASE_URL) || cleanSetting(process.env.OPENAI_BASE_URL),
      model: cleanSetting(process.env.OPENAI_TRANSCRIPTION_MODEL) || DEFAULT_MODELS.transcription,
      apiKeyName: "OPENAI_TRANSCRIPTION_API_KEY"
    };
  }

  return {
    apiKey: cleanSetting(process.env.OPENAI_TEXT_API_KEY) || cleanSetting(process.env.OPENAI_API_KEY),
    baseURL: cleanSetting(process.env.OPENAI_TEXT_BASE_URL) || cleanSetting(process.env.OPENAI_BASE_URL),
    model: cleanSetting(process.env.OPENAI_TEXT_MODEL) || DEFAULT_MODELS.text,
    apiKeyName: "OPENAI_TEXT_API_KEY"
  };
}

function maskApiKey(apiKey?: string | null) {
  const value = cleanSetting(apiKey);
  if (!value) return undefined;
  if (value.length <= 8) return "Saved key";
  return `${value.slice(0, 3)}...${value.slice(-4)}`;
}

export async function resolveProviderConfig(kind: ProviderKind): Promise<ResolvedProviderConfig> {
  const env = providerEnv(kind);
  const setting = await prisma.apiProviderSetting.findUnique({ where: { kind } });
  const customApiKey = cleanSetting(setting?.apiKey);
  const customBaseURL = cleanSetting(setting?.baseUrl);
  const customModel = cleanSetting(setting?.model);

  return {
    apiKey: customApiKey || env.apiKey,
    baseURL: customBaseURL || env.baseURL,
    model: customModel || env.model,
    apiKeySource: customApiKey ? "custom" : env.apiKey ? "environment" : "missing",
    baseURLSource: customBaseURL ? "custom" : env.baseURL ? "environment" : "default",
    modelSource: customModel ? "custom" : env.model !== DEFAULT_MODELS[kind] ? "environment" : "default"
  };
}

async function createClient(kind: ProviderKind) {
  const config = await resolveProviderConfig(kind);
  const env = providerEnv(kind);

  if (!config.apiKey) {
    throw new Error(`${env.apiKeyName} or OPENAI_API_KEY is not configured.`);
  }

  const clients = globalForOpenAI.openAIClients ?? new Map<string, OpenAI>();
  globalForOpenAI.openAIClients = clients;

  const cacheKey = [kind, config.apiKey, config.baseURL || ""].join(":");
  const cachedClient = clients.get(cacheKey);
  if (cachedClient) return cachedClient;

  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL
  });
  clients.set(cacheKey, client);
  return client;
}

export function getProviderLabel(kind: ProviderKind) {
  return kind === "transcription" ? "Transcription" : "Summary & minutes";
}

export async function getTranscriptionClient() {
  return createClient("transcription");
}

export async function getTextClient() {
  return createClient("text");
}

export async function getOpenAIClient() {
  return getTextClient();
}

export async function getTranscriptionModel() {
  return (await resolveProviderConfig("transcription")).model;
}

export async function getTextModel() {
  return (await resolveProviderConfig("text")).model;
}

export async function getProviderSettings() {
  const [transcriptionSetting, textSetting, transcription, text] = await Promise.all([
    prisma.apiProviderSetting.findUnique({ where: { kind: "transcription" } }),
    prisma.apiProviderSetting.findUnique({ where: { kind: "text" } }),
    resolveProviderConfig("transcription"),
    resolveProviderConfig("text")
  ]);

  return {
    providers: {
      transcription: {
        label: getProviderLabel("transcription"),
        configured: Boolean(transcription.apiKey),
        apiKeySource: transcription.apiKeySource,
        apiKeyPreview: maskApiKey(transcriptionSetting?.apiKey),
        customApiKeySet: Boolean(cleanSetting(transcriptionSetting?.apiKey)),
        baseURL: transcription.baseURL || "",
        customBaseURL: cleanSetting(transcriptionSetting?.baseUrl) || "",
        baseURLSource: transcription.baseURLSource,
        model: transcription.model,
        customModel: cleanSetting(transcriptionSetting?.model) || "",
        modelSource: transcription.modelSource
      },
      text: {
        label: getProviderLabel("text"),
        configured: Boolean(text.apiKey),
        apiKeySource: text.apiKeySource,
        apiKeyPreview: maskApiKey(textSetting?.apiKey),
        customApiKeySet: Boolean(cleanSetting(textSetting?.apiKey)),
        baseURL: text.baseURL || "",
        customBaseURL: cleanSetting(textSetting?.baseUrl) || "",
        baseURLSource: text.baseURLSource,
        model: text.model,
        customModel: cleanSetting(textSetting?.model) || "",
        modelSource: text.modelSource
      }
    }
  };
}
