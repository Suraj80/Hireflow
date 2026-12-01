import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText, LoaderCircle, MailCheck, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAlertDialog } from "@/components/ConfirmAlertDialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { offersApi } from "@/features/offers/api";
import {
  formatOfferDate,
  formatOfferMoney,
  offerStatusTone,
  triggerBlobDownload,
} from "@/features/offers/helpers";
import { Offer, OfferStatus } from "@/features/offers/types";
import { settingsApi } from "@/features/settings/api";

function LoadingState() {
  return (
    <div className="mx-auto max-w-4xl">
      <Card className="border border-border">
        <CardContent className="flex items-center gap-3 p-8 text-muted-foreground">
          <LoaderCircle className="h-5 w-5 animate-spin" />
          Loading offer details...
        </CardContent>
      </Card>
    </div>
  );
}

export default function OfferDetailPage() {
  const { offerId = "" } = useParams();
  const navigate = useNavigate();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [companyName, setCompanyName] = useState("HireFlow");

  const loadOffer = async () => {
    try {
      setLoading(true);
      const [response, workspace] = await Promise.all([
        offersApi.getById(offerId),
        settingsApi.getWorkspace().catch(() => null),
      ]);
      setOffer(response);
      setCompanyName(workspace?.companyName || "HireFlow");
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Unable to load offer");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOffer();
  }, [offerId]);

  const handleDownloadPdf = async () => {
    if (!offer) {
      return;
    }

    try {
      setWorking(true);
      const blob = await offersApi.downloadPdf(offer.id);
      const fileName = `${(offer.candidate?.name || "candidate").replace(/\s+/g, "-").toLowerCase()}-offer-v${offer.version}.pdf`;
      triggerBlobDownload(blob, fileName);
      toast.success("Offer PDF downloaded");
    } catch (downloadError) {
      const message =
        (downloadError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (downloadError instanceof Error ? downloadError.message : "Unable to download offer PDF");
      toast.error(message);
    } finally {
      setWorking(false);
    }
  };

  const handleSendOffer = async () => {
    if (!offer) {
      return;
    }

    try {
      setWorking(true);
      const updatedOffer = await offersApi.send(offer.id);
      setOffer(updatedOffer);
      toast.success("Offer marked as sent");
    } catch (sendError) {
      const message =
        (sendError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (sendError instanceof Error ? sendError.message : "Unable to send offer");
      toast.error(message);
    } finally {
      setWorking(false);
    }
  };

  const handleUpdateStatus = async (status: OfferStatus) => {
    if (!offer) {
      return;
    }

    try {
      setWorking(true);
      const updatedOffer = await offersApi.updateStatus(offer.id, status);
      setOffer(updatedOffer);
      toast.success(`Offer marked ${status.toLowerCase()}`);
    } catch (statusError) {
      const message =
        (statusError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (statusError instanceof Error ? statusError.message : "Unable to update offer");
      toast.error(message);
    } finally {
      setWorking(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!offer) {
      return;
    }

    try {
      setWorking(true);
      await offersApi.remove(offer.id);
      toast.success("Offer deleted");
      setDeleteConfirmOpen(false);
      navigate("/offers");
    } catch (deleteError) {
      const message =
        (deleteError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
        (deleteError instanceof Error ? deleteError.message : "Unable to delete offer");
      toast.error(message);
    } finally {
      setWorking(false);
    }
  };

  if (loading) {
    return <LoadingState />;
  }

  if (error || !offer) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 animate-fade-in">
        <Link to="/offers">
          <Button variant="ghost" size="icon" className="h-10 w-10 rounded-2xl">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <Alert variant="destructive" className="border border-destructive/20">
          <AlertTitle>Unable to load offer</AlertTitle>
          <AlertDescription>{error || "Offer not found"}</AlertDescription>
        </Alert>
      </div>
    );
  }

  const departmentLabel = offer.job?.department || "Department";

  const nextStepHint: Record<OfferStatus, string> = {
    Draft: "When the letter looks right, mark it sent to notify the candidate by email.",
    Sent: "Record the candidate's response once you've heard back.",
    Accepted: "Offer accepted. Download the PDF for your records if needed.",
    Declined: "Offer declined. You can remove this record or keep it for audit.",
    Withdrawn: "Offer withdrawn. No further action is required.",
    Expired: "This offer has expired.",
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 animate-fade-in pb-8">
      <div className="flex items-center justify-between gap-3">
        <Link to="/offers">
          <Button variant="ghost" className="rounded-2xl" type="button">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to offers
          </Button>
        </Link>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="outline" className="rounded-2xl" onClick={() => navigate(`/offers/${offer.id}/edit`)}>
            <Pencil className="mr-2 h-4 w-4" />
            Edit
          </Button>
          <Button
            variant="outline"
            className="rounded-2xl border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={working}
            onClick={() => setDeleteConfirmOpen(true)}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Delete
          </Button>
        </div>
      </div>

      <Card className="border border-border">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{departmentLabel}</Badge>
              <Badge variant="outline">Version {offer.version}</Badge>
              <Badge variant="outline" className={`border ${offerStatusTone[offer.status]}`}>
                {offer.status}
              </Badge>
            </div>
            <Button variant="outline" className="rounded-2xl" disabled={working} onClick={() => void handleDownloadPdf()}>
              <Download className="mr-2 h-4 w-4" />
              Download PDF
            </Button>
          </div>
          <CardTitle className="mt-2 text-2xl">{offer.title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-border/80 p-4">
              <p className="text-sm text-muted-foreground">Candidate</p>
              <p className="mt-1 font-medium">{offer.candidate?.name || "Candidate"}</p>
              {offer.candidate?.email ? (
                <p className="mt-1 text-xs text-muted-foreground">{offer.candidate.email}</p>
              ) : null}
            </div>
            <div className="rounded-2xl border border-border/80 p-4">
              <p className="text-sm text-muted-foreground">Company</p>
              <p className="mt-1 font-medium">{companyName}</p>
            </div>
            <div className="rounded-2xl border border-border/80 p-4">
              <p className="text-sm text-muted-foreground">Compensation</p>
              <p className="mt-1 font-medium">{formatOfferMoney(offer.salaryAmount, offer.currency)}</p>
              {offer.bonusAmount !== null || offer.equity ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Bonus {formatOfferMoney(offer.bonusAmount, offer.currency)}
                  {offer.equity ? ` · Equity ${offer.equity}` : ""}
                </p>
              ) : null}
            </div>
            <div className="rounded-2xl border border-border/80 p-4">
              <p className="text-sm text-muted-foreground">Start / expires</p>
              <p className="mt-1 font-medium">
                {formatOfferDate(offer.startDate)} | {formatOfferDate(offer.expiresAt)}
              </p>
            </div>
          </div>

          {offer.job?.title ? (
            <p className="text-sm text-muted-foreground">
              Linked job: <span className="font-medium text-foreground">{offer.job.title}</span>
            </p>
          ) : null}

          <div className="rounded-2xl border border-border/80 p-5">
            <div className="mb-3 flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <p className="font-medium">Offer letter</p>
            </div>
            <div className="prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: offer.letterHtml }} />
          </div>

          {(offer.decisionName || offer.decisionMessage) && (
            <div className="rounded-2xl border border-border/80 bg-muted/20 p-4 text-sm">
              {offer.decisionName ? (
                <p>
                  <span className="text-muted-foreground">Decision by:</span> {offer.decisionName}
                </p>
              ) : null}
              {offer.decisionMessage ? (
                <p className="mt-1">
                  <span className="text-muted-foreground">Note:</span> {offer.decisionMessage}
                </p>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="border border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-base font-semibold">Next steps</CardTitle>
          <p className="text-sm text-muted-foreground">{nextStepHint[offer.status]}</p>
        </CardHeader>
        <CardContent className="space-y-4 pt-0">
          {offer.status === "Draft" ? (
            <Button className="h-11 w-full rounded-2xl sm:w-auto" disabled={working} onClick={() => void handleSendOffer()}>
              <MailCheck className="mr-2 h-4 w-4" />
              Mark as sent
            </Button>
          ) : null}

          {offer.status === "Sent" ? (
            <div className="space-y-3">
              <p className="text-sm font-medium">Candidate response</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <Button className="h-11 rounded-2xl" disabled={working} onClick={() => void handleUpdateStatus("Accepted")}>
                  Mark accepted
                </Button>
                <Button
                  variant="outline"
                  className="h-11 rounded-2xl"
                  disabled={working}
                  onClick={() => void handleUpdateStatus("Declined")}
                >
                  Mark declined
                </Button>
              </div>
              <Button
                variant="link"
                className="h-auto px-0 text-muted-foreground"
                disabled={working}
                onClick={() => void handleUpdateStatus("Withdrawn")}
              >
                Withdraw this offer
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="border border-border">
        <CardHeader>
          <CardTitle className="text-lg">Version history</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {offer.versions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No amendments recorded yet.</p>
          ) : (
            offer.versions.map((version) => (
              <div key={`${version.version}-${version.changedAt}`} className="rounded-2xl border border-border/80 p-4">
                <div className="flex items-center justify-between gap-4">
                  <p className="font-medium">Version {version.version}</p>
                  <p className="text-xs text-muted-foreground">{new Date(version.changedAt).toLocaleString()}</p>
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {version.changedBy?.name || "Unknown"} | {formatOfferMoney(version.salaryAmount, version.currency)}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      <ConfirmAlertDialog
        open={deleteConfirmOpen}
        onOpenChange={setDeleteConfirmOpen}
        title="Delete this offer?"
        description={
          offer
            ? `This permanently removes the offer for ${offer.candidate?.name || "this candidate"}.`
            : "This permanently removes the offer."
        }
        confirmLabel="Delete offer"
        destructive
        loading={working}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
