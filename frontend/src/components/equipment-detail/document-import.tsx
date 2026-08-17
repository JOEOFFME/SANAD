"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FileCheck2,
  FileText,
  LoaderCircle,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import type { AssetOut } from "@/lib/api/types";
import {
  deleteAssetDocument,
  listAssetDocuments,
  uploadAssetDocument,
} from "@/lib/api/knowledge";

const acceptedExtensions = ["pdf", "txt", "md", "docx"];
const maxFileSize = 20 * 1024 * 1024;

export function DocumentImport({ asset }: { asset: AssetOut }) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const documents = useQuery({
    queryKey: ["assets", asset.id, "documents"],
    queryFn: () => listAssetDocuments(asset.id),
  });
  const upload = useMutation({
    mutationFn: uploadAssetDocument,
    onSuccess: async () => {
      setFile(null);
      setTitle("");
      await queryClient.invalidateQueries({
        queryKey: ["assets", asset.id, "documents"],
      });
      await queryClient.invalidateQueries({ queryKey: ["assets"] });
    },
  });
  const remove = useMutation({
    mutationFn: (documentId: number) =>
      deleteAssetDocument(asset.id, documentId),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ["assets", asset.id, "documents"],
      }),
  });

  const validateAndSetFile = (candidate: File | undefined) => {
    if (!candidate) return;
    const extension = candidate.name.split(".").at(-1)?.toLowerCase();
    if (!extension || !acceptedExtensions.includes(extension)) {
      setValidationError("Format accepté : PDF, TXT, MD ou DOCX.");
      return;
    }
    if (candidate.size > maxFileSize) {
      setValidationError("Le document dépasse la limite de 20 Mo.");
      return;
    }
    setValidationError(null);
    setFile(candidate);
    setTitle(candidate.name.replace(/\.[^.]+$/, ""));
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    validateAndSetFile(event.target.files?.[0]);
    event.target.value = "";
  };
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    validateAndSetFile(event.dataTransfer.files[0]);
  };

  return (
    <section className="overflow-hidden rounded-lg border border-white bg-white shadow-[0_8px_30px_rgba(15,23,42,0.07)] ring-1 ring-inset ring-slate-200/80">
      <div className="border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2">
          <FileText className="size-4 text-brand" aria-hidden="true" />
          <h2 className="text-sm font-bold text-slate-950">
            Documentation spécifique
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Procédures et manuels indexés pour {asset.code}
        </p>
      </div>

      <div className="p-4">
        <div
          className="flex min-h-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/80 px-4 py-4 text-center transition-colors hover:border-blue-400 hover:bg-blue-50"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              inputRef.current?.click();
            }
          }}
        >
          <UploadCloud className="size-6 text-brand" aria-hidden="true" />
          <p className="mt-2 text-sm font-bold text-slate-900">
            Déposer un document
          </p>
          <p className="mt-1 text-xs text-slate-500">
            PDF, TXT, MD, DOCX · 20 Mo max.
          </p>
        </div>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept=".pdf,.txt,.md,.docx"
          onChange={handleFileChange}
        />

        {validationError ? (
          <p className="mt-2 text-xs font-semibold text-red-700">
            {validationError}
          </p>
        ) : null}

        {file ? (
          <div className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
            <div className="flex items-center gap-3">
              <FileText className="size-5 shrink-0 text-brand" />
              <p className="min-w-0 flex-1 truncate text-xs font-bold text-slate-900">
                {file.name}
              </p>
              <button
                type="button"
                className="flex size-8 items-center justify-center rounded text-slate-500 hover:bg-white"
                onClick={() => setFile(null)}
                aria-label="Retirer le document"
                title="Retirer le document"
              >
                <X className="size-4" />
              </button>
            </div>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-label="Titre du document"
              className="mt-3 h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm outline-none focus:border-blue-500"
            />
            <button
              type="button"
              disabled={!title.trim() || upload.isPending}
              onClick={() =>
                upload.mutate({ assetId: asset.id, file, title: title.trim() })
              }
              className="mt-3 inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-700 disabled:bg-slate-300"
            >
              {upload.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <UploadCloud className="size-4" />
              )}
              Importer et indexer
            </button>
          </div>
        ) : null}

        {upload.isError ? (
          <p className="mt-2 text-xs font-semibold text-red-700">
            {upload.error.message}
          </p>
        ) : null}

        <div className="mt-4 border-t border-slate-200 pt-3">
          <p className="text-[11px] font-bold uppercase text-slate-500">
            Documents liés
          </p>
          {documents.isPending ? (
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-500">
              <LoaderCircle className="size-4 animate-spin" />
              Chargement
            </div>
          ) : documents.data?.length ? (
            <div className="mt-2 divide-y divide-slate-100">
              {documents.data.map((document) => (
                <div
                  key={document.id}
                  className="flex min-h-12 items-center gap-3 py-2"
                >
                  <FileCheck2 className="size-4 shrink-0 text-blue-600" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-slate-800">
                      {document.title}
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {(document.size_bytes / 1024 / 1024).toLocaleString(
                        "fr-FR",
                        { maximumFractionDigits: 2 },
                      )}{" "}
                      Mo · {document.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={remove.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Supprimer « ${document.title} » de ${asset.code} ?`,
                        )
                      ) {
                        remove.mutate(document.id);
                      }
                    }}
                    className="flex size-8 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-700"
                    aria-label={`Supprimer ${document.title}`}
                    title="Supprimer"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-400">
              Aucun document lié à cet actif.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
