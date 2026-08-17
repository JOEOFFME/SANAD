import { apiRequest } from "./client";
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
  return apiRequest<AssetDocument>(
    `/knowledge/assets/${assetId}/documents`,
    { method: "POST", body: formData },
  );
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
