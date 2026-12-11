import { NEXT_PUBLIC_API_URL } from "@/lib/utils";
import { NextRequest, NextResponse } from "next/server";

/**
 * Confirm an official case import. The backend re-verifies the files and
 * creates the cases as one batch in a single transaction.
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
          message: "The EG file is required.",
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
      `${NEXT_PUBLIC_API_URL}/official-case-import/apply`,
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
    console.error("Error applying official case import:", error);
    return NextResponse.json(
      {
        ok: false,
        message: "The import did not apply and nothing was created.",
      },
      { status: 500 },
    );
  }
}
