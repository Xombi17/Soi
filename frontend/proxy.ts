import { NextResponse, type NextRequest } from "next/server";

/** Someone opened a picture's address as a page, so send them to the site instead. */
export function proxy(request: NextRequest) {
  return NextResponse.redirect(new URL("/", request.url));
}

// The header test sits in the matcher so ordinary image loads never run this and stay cached.
// Next reads this object at build time, so the values have to be written out.
export const config = {
  matcher: [
    { source: "/_next/image", has: [{ type: "header", key: "sec-fetch-dest", value: "document" }] },
    { source: "/_next/static/media/:file(.+\\.(?:webp|avif|png|jpg))", has: [{ type: "header", key: "sec-fetch-dest", value: "document" }] },
  ],
};
