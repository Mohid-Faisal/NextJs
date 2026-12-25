import { NextResponse } from "next/server";

export async function GET() {
  const qs = new URLSearchParams({
    redirect_uri: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/auth/google/callback`,
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    access_type: "offline",
    response_type: "code",
    prompt: "consent",
    scope: "https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email",
  }).toString();
  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${qs}`);
}
