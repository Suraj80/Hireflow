import { useEffect, useMemo, useState } from "react";
import { AlertCircle, Download, ExternalLink, FileText, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatTimestamp } from "@/features/candidates/helpers";
import { ResumeMeta } from "@/features/candidates/types";

type ResumeViewerProps = {
  resumeUrl: string;
  resumeMeta: ResumeMeta;
  uploadedAt?: string;
  title?: string;
  emptyTitle?: string;
  emptyDescription?: string;
};

const resolveAssetUrl = (url: string) => {
  try {
    const resolved = new URL(url, window.location.origin);
    if (import.meta.env.DEV && resolved.pathname.startsWith("/uploads/")) {
      return `${window.location.origin}${resolved.pathname}`;
    }

    return resolved.href;
  } catch {
    return url;
  }
};

const detectPdf = (resumeUrl: string, resumeMeta: ResumeMeta) => {
  const normalizedUrl = resumeUrl.toLowerCase().split("?")[0];
  return (
    resumeMeta.mimeType === "application/pdf" ||
    resumeMeta.filename.toLowerCase().endsWith(".pdf") ||
    normalizedUrl.endsWith(".pdf")
  );
};

export function ResumeViewer({
  resumeUrl,
  resumeMeta,
  uploadedAt,
  title = "Candidate resume",
  emptyTitle = "No resume uploaded",
  emptyDescription = "This candidate does not have a resume attached yet. Recruiters can upload one from the edit form.",
}: ResumeViewerProps) {
  const assetUrl = useMemo(() => resolveAssetUrl(resumeUrl), [resumeUrl]);
  const isPdf = useMemo(() => detectPdf(assetUrl, resumeMeta), [assetUrl, resumeMeta]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    if (!assetUrl || !isPdf) {
      setPreviewUrl(null);
      setPreviewError(null);
      return;
    }

    let objectUrl: string | null = null;
    let active = true;

    const loadPreview = async () => {
      setLoadingPreview(true);
      setPreviewError(null);
      setPreviewUrl(null);

      try {
        const response = await fetch(assetUrl, {
          method: "GET",
          mode: "cors",
          credentials: "omit",
        });

        if (!response.ok) {
          throw new Error("Unable to load resume preview");
        }

        const blob = await response.blob();
        const pdfBlob =
          blob.type === "application/pdf"
            ? blob
            : new Blob([blob], { type: "application/pdf" });

        objectUrl = URL.createObjectURL(pdfBlob);

        if (active) {
          setPreviewUrl(objectUrl);
        }
      } catch {
        if (active) {
          setPreviewError("Preview could not be loaded. Use open or download instead.");
        }
      } finally {
        if (active) {
          setLoadingPreview(false);
        }
      }
    };

    void loadPreview();

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [assetUrl, isPdf]);

  useEffect(
    () => () => {
      if (previewUrl?.startsWith("blob:")) {
        URL.revokeObjectURL(previewUrl);
      }
    },
    [previewUrl],
  );

  if (!resumeUrl) {
    return (
      <Card className="rounded-[28px] border border-dashed border-border/80">
        <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-3xl bg-muted">
            <FileText className="h-6 w-6 text-muted-foreground" />
          </div>
          <h3 className="mt-4 text-lg font-semibold">{emptyTitle}</h3>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{emptyDescription}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rounded-[28px] border border-border/80 shadow-sm">
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-lg">{resumeMeta.filename || title}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">
            {resumeMeta.size ? `${Math.round(resumeMeta.size / 1024)} KB` : "Unknown size"}
            {uploadedAt ? ` | last updated ${formatTimestamp(uploadedAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-10 rounded-2xl">
            <a href={assetUrl} target="_blank" rel="noreferrer">
              <ExternalLink className="mr-2 h-4 w-4" />
              Open
            </a>
          </Button>
          <Button asChild className="h-10 rounded-2xl">
            <a href={assetUrl} download={resumeMeta.filename || undefined} target="_blank" rel="noreferrer">
              <Download className="mr-2 h-4 w-4" />
              Download
            </a>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {isPdf ? (
          <div className="overflow-hidden rounded-[24px] border border-border bg-muted/20">
            {loadingPreview ? (
              <div className="flex h-[780px] items-center justify-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle className="h-5 w-5 animate-spin" />
                Loading preview...
              </div>
            ) : previewUrl ? (
              <iframe
                src={previewUrl}
                title={resumeMeta.filename || title}
                className="h-[780px] w-full bg-background"
              />
            ) : (
              <div className="flex h-[420px] flex-col items-center justify-center gap-3 px-6 text-center">
                <AlertCircle className="h-8 w-8 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  {previewError || "Preview unavailable right now."}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-[24px] border border-dashed border-border/80 bg-muted/20 p-10 text-center">
            <p className="font-medium">Inline preview is not available for DOCX files</p>
            <p className="mt-2 text-sm text-muted-foreground">Use Open to review the file in a new browser tab.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}