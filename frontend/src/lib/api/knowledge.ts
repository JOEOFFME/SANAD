import { API_BASE_URL } from "@/lib/config";
import { apiRequest, ApiError } from "./client";
import type {
  AgentFeedbackResponse,
  AssetDocument,
} from "./types";

interface UploadAssetDocumentInput {
  assetId: number;
  file: File;
  title?: string;
}

interface RequestAgentFeedbackInput {
  assetId: number;
  query: string;
}

export const listAssetDocuments = (assetId: number): Promise<AssetDocument[]> =>
  apiRequest<AssetDocument[]>(`/knowledge/assets/${assetId}/documents`);

export async function uploadAssetDocument({
  assetId,
  file,
  title,
}: UploadAssetDocumentInput): Promise<AssetDocument> {
  const formData = new FormData();
  formData.set("file", file);
  if (title) formData.set("title", title);

  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/knowledge/assets/${assetId}/documents`,
      { method: "POST", body: formData },
    );
  } catch (error) {
    throw new ApiError("Le serveur SANAD est inaccessible.", 0, error);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | { detail?: unknown }
      | null;
    throw new ApiError(
      typeof body?.detail === "string"
        ? body.detail
        : "Le document n’a pas pu être importé.",
      response.status,
      body?.detail,
    );
  }
  return (await response.json()) as AssetDocument;
}

export const deleteAssetDocument = (
  assetId: number,
  documentId: number,
): Promise<void> =>
  apiRequest<void>(
    `/knowledge/assets/${assetId}/documents/${documentId}`,
    { method: "DELETE" },
  );

export const requestAgentFeedback = ({
  assetId,
  query,
}: RequestAgentFeedbackInput): Promise<AgentFeedbackResponse> =>
  apiRequest<AgentFeedbackResponse>("/knowledge/feedback", {
    method: "POST",
    body: JSON.stringify({ asset_id: assetId, query }),
  });
