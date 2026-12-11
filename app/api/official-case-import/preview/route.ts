import { NEXT_PUBLIC_API_URL } from "@/lib/utils";
import { NextRequest, NextResponse } from "next/server";

/**
 * Check the Access exports before creating any official cases. The backend
 * verifies the files and returns a preview. Nothing is written.
 */

function getAuthHeader(request: NextRequest): string | undefined {
  const header = request.headers.get("authorization");
  if (header) return header;
  const accessToken = request.cookies.get("accessToken")?.value;
  if (accessToken) return `Bearer ${accessToken}`;
  return undefined;
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const egFile = formData.get("egFile");
    if (!(egFile instanceof File)) {
      return NextResponse.json(
        {
          ok: false,
          fileErrors: [
            {
              file: "eg",
              missing: [],
              message: "The EG file is required.",
            },
          ],
        },
        { status: 400 },
      );
    }

    const backendFormData = new FormData();
    backendFormData.append("egFile", egFile, egFile.name);

    const recordAdminFile = formData.get("recordAdminFile");
    if (recordAdminFile instanceof File) {
      backendFormData.append(
        "recordAdminFile",
        recordAdminFile,
        recordAdminFile.name,
      );
    }

    const paFile = formData.get("paFile");
    if (paFile instanceof File) {
      backendFormData.append("paFile", paFile, paFile.name);
    }

    const tranches = formData.get("tranches");
    if (typeof tranches === "string" && tranches) {
      backendFormData.append("tranches", tranches);
    }

    const authHeader = getAuthHeader(request);
    const headers: Record<string, string> = {};
    if (authHeader) headers.Authorization = authHeader;

    const backendResponse = await fetch(
      `${NEXT_PUBLIC_API_URL}/official-case-import/preview`,
      { method: "POST", headers, body: backendFormData },
    );

    const text = await backendResponse.text();
    let body: unknown = { raw: text };
    try {
      body = JSON.parse(text);
    } catch {
      // keep raw
    }
    return NextResponse.json(body, { status: backendResponse.status });
  } catch (error) {
    console.error("Error previewing official case import:", error);
    return NextResponse.json(
      {
        ok: false,
        fileErrors: [],
        message:
          "The check request failed before any data could be checked.",
      },
      { status: 500 },
    );
  }
}
