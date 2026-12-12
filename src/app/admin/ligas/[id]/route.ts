import { NextResponse, type NextRequest } from "next/server";
import { urlSite } from "@/lib/site";

/** Endereço antigo: a liga agora é gerenciada em /ligas/<id> (pela dona ou pelo admin). */
export async function GET(request: NextRequest, ctx: RouteContext<"/admin/ligas/[id]">) {
  const { id } = await ctx.params;
  return NextResponse.redirect(`${urlSite(request)}/ligas/${/^\d+$/.test(id) ? id : ""}`);
}
