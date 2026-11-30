import { NextResponse } from 'next/server';

/**
 * Exposes safe boolean availability flags for optional cloud AI keys.
 * Never returns secret values. Lets Settings show a clear "key not set"
 * notice for optional cloud features while confirming zero-config offline mode is active.
 */
export async function GET() {
  return NextResponse.json({
    offlineNlpActive: true,
    webSpeechSupportedClientSide: true,
    optionalKeys: {
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
    },
  });
}
