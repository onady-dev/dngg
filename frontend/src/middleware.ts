import { NextRequest, NextResponse } from "next/server";

const WWW_HOST = "www.dngg.one";

export function middleware(request: NextRequest) {
  const hostname = request.headers.get("host")?.split(":", 1)[0].toLowerCase();

  if (hostname !== WWW_HOST) {
    return NextResponse.next();
  }

  const destination = request.nextUrl.clone();
  destination.protocol = "https:";
  destination.hostname = "dngg.one";
  destination.port = "";

  return NextResponse.redirect(destination, 301);
}
