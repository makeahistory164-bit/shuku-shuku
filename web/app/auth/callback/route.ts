import { NextResponse, type NextRequest } from "next/server";
import { PENDING_INVITE_COOKIE } from "@/lib/invite";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { origin, searchParams } = request.nextUrl;
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // 招待リンクからログインした人は、招待の受け取りに戻す
      const invite = request.cookies.get(PENDING_INVITE_COOKIE)?.value;
      const destination = invite && /^[0-9a-f]{64}$/.test(invite) ? `/invite/${invite}` : "/";
      const response = NextResponse.redirect(`${origin}${destination}`);
      response.cookies.delete(PENDING_INVITE_COOKIE);
      return response;
    }
  }

  return NextResponse.redirect(`${origin}/login?error=1`);
}
