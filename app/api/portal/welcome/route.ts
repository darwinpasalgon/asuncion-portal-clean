import { NextRequest } from "next/server";
import { learningHeaders, learningRows } from "@/lib/learning-server";
import { SUPABASE_URL } from "@/lib/supabase-config";
import { portalGreeting } from "@/lib/portal-greeting";
import meSpeak from "mespeak";
import config from "mespeak/src/mespeak_config.json";
import english from "mespeak/voices/en/en-us.json";

export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
meSpeak.loadConfig(config);
meSpeak.loadVoice(english);

// The audio URL contains no name. Only the signed-in user's profile supplies it.
export async function GET(request: NextRequest) {
  const token = request.cookies.get("anhs-access-token")?.value;
  if (!token) return new Response(null, { status: 401, headers });
  const identity = await fetch(SUPABASE_URL + "/auth/v1/user", {
    headers: learningHeaders(token), cache: "no-store",
  });
  if (!identity.ok) return new Response(null, { status: 401, headers });
  const { id } = await identity.json();
  if (!id) return new Response(null, { status: 401, headers });
  const [profile] = await learningRows(
    `profiles?id=eq.${encodeURIComponent(id)}&select=full_name,account_status,must_change_password&limit=1`, token,
  );
  if (profile?.account_status !== "active" || profile.must_change_password) {
    return new Response(null, { status: 403, headers });
  }
  const wav = meSpeak.speak(portalGreeting(String(profile.full_name ?? "").slice(0, 180)), {
    rawdata: "buffer", variant: "f2", pitch: 56, speed: 150,
  });
  return new Response(new Uint8Array(wav), { headers: { ...headers, "Content-Type": "audio/wav" } });
}
