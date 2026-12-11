import { NEXT_PUBLIC_API_URL } from "@/lib/utils";
import { NextRequest, NextResponse } from "next/server";
import type { GetCasesResponse } from "./types";
import { buildBackendCasesQuery, parseBackendCases } from "@/lib/cases-query";

function getAuthHeader(request: NextRequest): string | undefined {
  const header = request.headers.get("authorization");
  if (header) return header;
  const accessToken = request.cookies.get("accessToken")?.value;
  if (accessToken) return `Bearer ${accessToken}`;
  return undefined;
}

export async function GET(request: NextRequest) {
    try {
        const { searchParams } = new URL(request.url);

        // Whitelisted filters (incl. tranche, page, pageSize, sort) go to the backend
        const queryString = buildBackendCasesQuery(searchParams);

        const url = `${NEXT_PUBLIC_API_URL}/cases${queryString ? `?${queryString}` : ''}`;

        console.log("Fetching cases from:", url);

        // Forward auth header if present
        const authHeader = getAuthHeader(request);
        const headers: Record<string, string> = {
            "Content-Type": "application/json",
        };
        if (authHeader) headers.Authorization = authHeader;

        // Forward to backend API
        const backendResponse = await fetch(url, {
            method: "GET",
            headers,
        });

        console.log("Backend response status:", backendResponse.status);

        if (!backendResponse.ok) {
            const errorText = await backendResponse.text();
            console.error("Backend API error:", errorText);

            return NextResponse.json(
                {
                    success: false,
                    error: `Backend API error: ${backendResponse.statusText}`
                } as GetCasesResponse,
                { status: backendResponse.status }
            );
        }

        const { cases, pagination } = parseBackendCases(await backendResponse.json());

        console.log(`Fetched ${cases.length} cases`);

        return NextResponse.json({
            success: true,
            cases,
            ...(pagination ?? {}),
        } as GetCasesResponse);

    } catch (error) {
        console.error("Error fetching cases:", error);

        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : "Failed to fetch cases"
            } as GetCasesResponse,
            { status: 500 }
        );
    }
}
