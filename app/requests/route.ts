import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { GET as session } from "../api/auth/me/route";
import { canManageRequests } from "@/lib/registrar-access";

export async function GET(request: NextRequest) {
  const staff = request.nextUrl.searchParams.get("view") === "queue";
  const headers = {"Cache-Control":"private, no-store","Content-Type":"text/html; charset=utf-8"};
  const auth = staff ? await session(request) : null;
  if (auth && (!auth.ok || !canManageRequests((await auth.json()).profile))) {
    return new Response('Registrar or super administrator access required. <a href="/">Sign in</a>',{status:403,headers});
  }
  const html = await readFile(join(process.cwd(),"app/requests/documents.html"),"utf8");
  const navigation = staff ? '<button id="queue">Registrar queue</button>' : "";
  const response = new NextResponse(html.replace("<!-- staff navigation -->", navigation),{headers});
  auth?.cookies.getAll().forEach(cookie => response.cookies.set(cookie));
  return response;
}
