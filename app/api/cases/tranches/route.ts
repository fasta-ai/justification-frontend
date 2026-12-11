import { NEXT_PUBLIC_API_URL } from "@/lib/utils";
import { NextRequest, NextResponse } from "next/server";
import type { GetTranchesResponse } from "../types";

function getAuthHeader(request: NextRequest): string | undefined {
  const header = request.headers.get("authorization");
  if (header) return header;
  const accessToken = request.cookies.get("accessToken")?.value;
  if (accessToken) return `Bearer ${accessToken}`;
  return undefined;
}

/** Distinct tranche labels with counts, for the Cases list dropdown. */
export async function GET(request: NextRequest) {
  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const authHeader = getAuthHeader(request);
    if (authHeader) headers.Authorization = authHeader;

    const backendResponse = await fetch(`${NEXT_PUBLIC_API_URL}/cases/tranches`, {
      method: "GET",
      headers,
    });

    if (!backendResponse.ok) {
      return NextResponse.json(
        {
          success: false,
          error: `Backend API error: ${backendResponse.statusText}`,
        } as GetTranchesResponse,
        { status: backendResponse.status },
      );
    }

    const body: unknown = await backendResponse.json();
    return NextResponse.json({
      success: true,
      tranches: Array.isArray(body) ? body : [],
    } as GetTranchesResponse);
  } catch (error) {
    console.error("Error fetching tranches:", error);
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : "Failed to fetch tranches",
      } as GetTranchesResponse,
      { status: 500 },
    );
  }
}
