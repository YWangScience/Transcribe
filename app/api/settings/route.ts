import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getProviderSettings, type ProviderKind } from "@/lib/openai";

export const runtime = "nodejs";

const PROVIDERS: ProviderKind[] = ["transcription", "text"];

function clean(value: unknown) {
  return typeof value === "string" ? value.trim() : undefined;
}

function hasOwn(record: Record<string, unknown>, key: string) {
  return Object.prototype.hasOwnProperty.call(record, key);
}

export async function GET() {
  return NextResponse.json(await getProviderSettings());
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as { providers?: Record<string, unknown> };
    const providers = body.providers && typeof body.providers === "object" ? body.providers : {};

    await Promise.all(
      PROVIDERS.map(async (kind) => {
        const raw = providers[kind];
        if (!raw || typeof raw !== "object") return;

        const input = raw as Record<string, unknown>;
        const data: { apiKey?: string | null; baseUrl?: string | null; model?: string | null } = {};

        if (input.clearApiKey === true) {
          data.apiKey = null;
        } else if (hasOwn(input, "apiKey")) {
          const apiKey = clean(input.apiKey);
          if (apiKey) data.apiKey = apiKey;
        }

        if (hasOwn(input, "baseURL")) {
          data.baseUrl = clean(input.baseURL) || null;
        }

        if (hasOwn(input, "model")) {
          data.model = clean(input.model) || null;
        }

        if (!Object.keys(data).length) return;

        await prisma.apiProviderSetting.upsert({
          where: { kind },
          create: { kind, ...data },
          update: data
        });
      })
    );

    return NextResponse.json(await getProviderSettings());
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not save API settings." },
      { status: 500 }
    );
  }
}
