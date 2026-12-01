import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BriefcaseBusiness, Building2, LoaderCircle, Mail, Save, UserRound } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StageBadge } from "@/features/candidates/components/StageBadge";
import { getCandidateInitials } from "@/features/candidates/helpers";
import { CandidateStage } from "@/features/candidates/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { offersApi } from "@/features/offers/api";
import { Offer, OfferFormValues, OfferMetaResponse } from "@/features/offers/types";
import { settingsApi } from "@/features/settings/api";

const currencyOptions = ["USD", "INR", "EUR", "GBP", "AED", "SGD", "AUD", "CAD"];

const defaultForm: OfferFormValues = {
  candidateId: "",
  title: "",
  salaryAmount: "",
  bonusAmount: "",
  equity: "",
  currency: "USD",
  startDate: "",
  expiresAt: "",
  letterHtml: "",
  notes: "",
};

const defaultMeta: OfferMetaResponse = {
  candidates: [],
  statuses: ["Draft", "Sent", "Accepted", "Declined", "Withdrawn", "Expired"],
};

type OfferCandidateOption = OfferMetaResponse["candidates"][number];

function OfferCandidateContextBar({ candidate }: { candidate: OfferCandidateOption | null }) {
  if (!candidate) {
    return (
      <Card className="rounded-[28px] border border-dashed border-border/80 bg-muted/15 shadow-sm">
        <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
              <UserRound className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <p className="font-semibold">Candidate context</p>
              <p className="text-sm text-muted-foreground">Select a candidate below to preview job, stage, and recruiter details.</p>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  const stage = candidate.stage as CandidateStage;

  return (
    <Card className="overflow-hidden rounded-[28px] border border-border/80 bg-gradient-to-br from-primary/[0.07] via-card to-card shadow-sm">
      <CardContent className="p-0">
        <div className="flex flex-col gap-5 p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="h-14 w-14 border border-border/60">
              <AvatarFallback className="text-sm font-semibold gradient-primary text-primary-foreground">
                {getCandidateInitials(candidate.name)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-lg font-semibold">{candidate.name}</p>
                {candidate.stage ? <StageBadge stage={stage} /> : null}
              </div>
              <a
                href={`mailto:${candidate.email}`}
                className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{candidate.email || "Email not available"}</span>
              </a>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:max-w-2xl lg:flex-1">
            <div className="rounded-2xl border border-border/70 bg-background/60 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <BriefcaseBusiness className="h-3.5 w-3.5" />
                Applied role
              </div>
              <p className="mt-1 truncate text-sm font-medium">{candidate.job?.title || "No linked job"}</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/60 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" />
                Department
              </div>
              <p className="mt-1 truncate text-sm font-medium">{candidate.job?.department || "Not set"}</p>
            </div>
            <div className="rounded-2xl border border-border/70 bg-background/60 px-4 py-3">
              <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
                <UserRound className="h-3.5 w-3.5" />
                Recruiter
              </div>
              <p className="mt-1 truncate text-sm font-medium">{candidate.recruiterAssigned?.name || "Unassigned"}</p>
            </div>
          </div>

          <Button variant="outline" className="shrink-0 rounded-2xl" asChild>
            <Link to={`/candidates/${candidate.id}`}>View profile</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

const toFormValues = (offer: Offer): OfferFormValues => ({
  candidateId: offer.candidate?.id || "",
  title: offer.title,
  salaryAmount: offer.salaryAmount === null ? "" : String(offer.salaryAmount),
  bonusAmount: offer.bonusAmount === null ? "" : String(offer.bonusAmount),
  equity: offer.equity,
  currency: offer.currency,
  startDate: offer.startDate ? new Date(offer.startDate).toISOString().slice(0, 10) : "",
  expiresAt: offer.expiresAt ? new Date(offer.expiresAt).toISOString().slice(0, 10) : "",
  letterHtml: offer.letterHtml,
  notes: offer.notes,
});

export default function CreateOfferPage() {
  const { offerId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [meta, setMeta] = useState<OfferMetaResponse>(defaultMeta);
  const [form, setForm] = useState<OfferFormValues>({
    ...defaultForm,
    candidateId: searchParams.get("candidateId") || "",
  });
  const [offer, setOffer] = useState<Offer | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState<"draft" | "finalize" | null>(null);
  const [workspaceCurrency, setWorkspaceCurrency] = useState(defaultForm.currency);

  useEffect(() => {
    const loadData = async () => {
      try {
        setLoading(true);
        const [metaResponse, offerResponse, workspaceResponse] = await Promise.all([
          offersApi.meta(),
          offerId ? offersApi.getById(offerId) : Promise.resolve(null),
          settingsApi.getWorkspace().catch(() => null),
        ]);

        setMeta(metaResponse);
        const nextWorkspaceCurrency = workspaceResponse?.defaultCurrency || defaultForm.currency;
        setWorkspaceCurrency(nextWorkspaceCurrency);

        if (!offerResponse) {
          const preselectedCandidateId = searchParams.get("candidateId");
          const preselected = preselectedCandidateId
            ? metaResponse.candidates.find((entry) => entry.id === preselectedCandidateId)
            : null;
          if (preselected?.existingOfferId) {
            toast.info("This candidate already has an offer. Opening it for edit.");
            navigate(`/offers/${preselected.existingOfferId}/edit`, { replace: true });
            return;
          }
        }

        if (offerResponse) {
          setOffer(offerResponse);
          setForm(toFormValues(offerResponse));
        } else if (searchParams.get("candidateId")) {
          setForm((current) => ({
            ...current,
            candidateId: searchParams.get("candidateId") || "",
            currency: current.currency === defaultForm.currency ? nextWorkspaceCurrency : current.currency,
          }));
        } else {
          setForm((current) => ({
            ...current,
            currency: current.currency === defaultForm.currency ? nextWorkspaceCurrency : current.currency,
          }));
        }

        setError(null);
      } catch (loadError) {
        const message =
          (loadError as { response?: { data?: { message?: string } } })?.response?.data?.message ||
          (loadError instanceof Error ? loadError.message : "Unable to load offer form");
        setError(message);
      } finally {
        setLoading(false);
      }
    };

    void loadData();
  }, [offerId, searchParams]);

  const candidateOptions = useMemo(
    () =>
      meta.candidates.filter(
        (candidate) => candidate.job && (offerId ? true : !candidate.existingOfferId)
      ),
    [meta.candidates, offerId]
  );

  const selectedCandidate = useMemo(
    () => candidateOptions.find((candidate) => candidate.id === form.candidateId) || null,
    [candidateOptions, form.candidateId]
  );

  const handleCandidateSelect = (candidateId: string) => {
    const matched = meta.candidates.find((entry) => entry.id === candidateId) || null;
    if (!offerId && matched?.existingOfferId) {
      toast.info("This candidate already has an offer. Opening it for edit.");
      navigate(`/offers/${matched.existingOfferId}/edit`);
      return;
    }

    const candidate = candidateOptions.find((entry) => entry.id === candidateId) || matched;
    setForm((current) => ({
      ...current,
      candidateId,
      title: current.title || candidate?.job?.title || "",
      currency: current.currency === defaultForm.currency ? workspaceCurrency : current.currency,
    }));
  };

  const handleSave = async (intent: "draft" | "finalize") => {
    if (!form.candidateId) {
      toast.error("Select a candidate to continue");
      return;
    }

    if (intent === "finalize" && !form.title.trim()) {
      toast.error("Offer title is required");
      return;
    }

    try {
      setWorking(intent);
      if (offerId) {
        await offersApi.update(offerId, form);
        toast.success(intent === "draft" ? "Draft saved" : "Offer updated");
        if (intent === "finalize") {
          navigate("/offers");
        }
        return;
      }

      const created = await offersApi.create(form, intent);
      toast.success(intent === "draft" ? "Draft saved" : "Offer created");
      if (intent === "draft") {
        navigate(`/offers/${created.id}/edit`, { replace: true });
        return;
      }

      navigate(`/offers/view/${created.id}`);
    } catch (saveError) {
      const conflict = saveError as { response?: { data?: { message?: string; existingOfferId?: string } } };
      const existingOfferId = conflict.response?.data?.existingOfferId;
      if (existingOfferId) {
        toast.info(conflict.response?.data?.message || "This candidate already has an offer. Opening it for edit.");
        navigate(`/offers/${existingOfferId}/edit`, { replace: true });
        return;
      }

      const message =
        conflict.response?.data?.message ||
        (saveError instanceof Error ? saveError.message : "Unable to save offer");
      toast.error(message);
    } finally {
      setWorking(null);
    }
  };

  const showDraftActions = !offerId || offer?.status === "Draft";

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Link to="/offers">
          <Button variant="ghost" size="icon" className="h-10 w-10 rounded-2xl">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{offerId ? "Edit offer" : "Create offer"}</h1>
          <p className="mt-1 text-muted-foreground">
            {offerId
              ? "Update terms, expiry, and letter content without cramming the workflow into a modal."
              : "Draft offer terms, expiry, and candidate-facing content in a full-page editor."}
          </p>
        </div>
      </div>

      {loading ? (
        <Card className="rounded-[28px] border border-border/80 shadow-sm">
          <CardContent className="flex items-center gap-3 p-10 text-muted-foreground">
            <LoaderCircle className="h-5 w-5 animate-spin" />
            Loading offer workspace...
          </CardContent>
        </Card>
      ) : error ? (
        <Card className="rounded-[28px] border border-destructive/20 shadow-sm">
          <CardContent className="p-10">
            <p className="font-medium text-destructive">Unable to load this offer form</p>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid max-w-none gap-6">
          <OfferCandidateContextBar candidate={selectedCandidate} />

          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle>Offer terms</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <div className="space-y-2">
                <Label>Candidate</Label>
                <Select value={form.candidateId} onValueChange={handleCandidateSelect} disabled={Boolean(offerId)}>
                  <SelectTrigger className="h-11 rounded-2xl">
                    <SelectValue placeholder="Select candidate" />
                  </SelectTrigger>
                  <SelectContent>
                    {candidateOptions.map((candidate) => (
                      <SelectItem key={candidate.id} value={candidate.id}>
                        {candidate.name} {candidate.job ? `| ${candidate.job.title}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Offer title</Label>
                <Input
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  className="h-11 rounded-2xl"
                  placeholder="Senior Product Designer"
                />
              </div>
              <div className="space-y-2">
                <Label>Base salary</Label>
                <Input
                  value={form.salaryAmount}
                  onChange={(event) => setForm((current) => ({ ...current, salaryAmount: event.target.value }))}
                  className="h-11 rounded-2xl"
                  placeholder="120000"
                />
              </div>
              <div className="space-y-2">
                <Label>Bonus</Label>
                <Input
                  value={form.bonusAmount}
                  onChange={(event) => setForm((current) => ({ ...current, bonusAmount: event.target.value }))}
                  className="h-11 rounded-2xl"
                  placeholder="10000"
                />
              </div>
              <div className="space-y-2">
                <Label>Currency</Label>
                <Select
                  value={form.currency}
                  onValueChange={(value) => setForm((current) => ({ ...current, currency: value }))}
                >
                  <SelectTrigger className="h-11 rounded-2xl">
                    <SelectValue placeholder="Select currency" />
                  </SelectTrigger>
                  <SelectContent>
                    {currencyOptions.map((currency) => (
                      <SelectItem key={currency} value={currency}>
                        {currency}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Currency defaults to the workspace setting{workspaceCurrency ? ` (${workspaceCurrency})` : ""}.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Equity</Label>
                <Input
                  value={form.equity}
                  onChange={(event) => setForm((current) => ({ ...current, equity: event.target.value }))}
                  className="h-11 rounded-2xl"
                  placeholder="0.10%"
                />
              </div>
              <div className="space-y-2">
                <Label>Start date</Label>
                <Input
                  type="date"
                  value={form.startDate}
                  onChange={(event) => setForm((current) => ({ ...current, startDate: event.target.value }))}
                  className="h-11 rounded-2xl"
                />
              </div>
              <div className="space-y-2">
                <Label>Expires on</Label>
                <Input
                  type="date"
                  value={form.expiresAt}
                  onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))}
                  className="h-11 rounded-2xl"
                />
              </div>
              <div className="space-y-2 md:col-span-2 xl:col-span-3">
                <Label>Offer notes</Label>
                <Textarea
                  value={form.notes}
                  onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))}
                  className="rounded-2xl min-h-[140px]"
                  placeholder="Internal negotiation context, approver notes, or amendment guidance"
                />
              </div>
            </CardContent>
          </Card>

          <Card className="rounded-[28px] border border-border/80 shadow-sm">
            <CardHeader>
              <CardTitle>Offer letter</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Textarea
                value={form.letterHtml}
                onChange={(event) => setForm((current) => ({ ...current, letterHtml: event.target.value }))}
                className="rounded-2xl min-h-[360px] font-mono text-sm"
                placeholder="Dear candidate, we are pleased to extend an offer..."
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="ghost" className="rounded-2xl" disabled={Boolean(working)} onClick={() => navigate("/offers")}>
                  Cancel
                </Button>
                {showDraftActions ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-2xl"
                    disabled={Boolean(working)}
                    onClick={() => void handleSave("draft")}
                  >
                    {working === "draft" ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                    Save draft
                  </Button>
                ) : null}
                <Button
                  type="button"
                  className="rounded-2xl"
                  disabled={Boolean(working)}
                  onClick={() => void handleSave("finalize")}
                >
                  {working === "finalize" ? <LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> : null}
                  {showDraftActions && !offerId ? "Create offer" : "Save changes"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
