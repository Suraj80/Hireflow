import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  closestCenter,
  DndContext,
  DragEndEvent,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { AlertCircle, Brain, GripVertical, Users2 } from "lucide-react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { candidatesApi } from "@/features/candidates/api";
import {
  formatRelative,
  getCandidateInitials,
  groupCandidatesByStage,
  scoreToneClass,
  stageOrder,
  stageToneClass,
} from "@/features/candidates/helpers";
import { Candidate, CandidateFilters, CandidateJobSummary, CandidateStage } from "@/features/candidates/types";
import { defaultCandidateFilters } from "@/features/candidates/store";
import { cn } from "@/lib/utils";

const stageDescriptions: Record<CandidateStage, string> = {
  Applied: "Fresh inbound applicants waiting for first review.",
  Screening: "Profiles currently being reviewed by the hiring team.",
  Interview: "Candidates actively in live interview loops.",
  Offer: "Finalists with offers drafted or in discussion.",
  Hired: "Accepted candidates ready for closeout.",
  Rejected: "Candidates that have exited the process.",
};

type PipelineCardProps = {
  candidate: Candidate;
  canManageCandidates: boolean;
};

type PipelineColumnProps = {
  stage: CandidateStage;
  candidates: Candidate[];
  canManageCandidates: boolean;
};

function LoadingState() {
  return (
    <div className="space-y-4">
      <div className="flex gap-4 overflow-hidden">
        {stageOrder.map((stage) => (
          <Skeleton key={stage} className="h-[560px] min-w-[320px] rounded-[28px]" />
        ))}
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <Card className="rounded-[28px] border border-dashed border-border/80 bg-card/70">
      <CardContent className="flex flex-col items-center justify-center px-6 py-16 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/10">
          <Users2 className="h-8 w-8 text-primary" />
        </div>
        <h2 className="mt-5 text-xl font-semibold">No candidates in this pipeline view</h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          New candidates will appear here as they move into the hiring process.
        </p>
      </CardContent>
    </Card>
  );
}

async function fetchAllCandidates(filters: CandidateFilters) {
  const baseParams = {
    ...filters,
    page: 1 as const,
    limit: 100 as const,
  };

  const firstPage = await candidatesApi.list(baseParams);

  if (firstPage.pagination.totalPages <= 1) {
    return firstPage;
  }

  const remainingPages = await Promise.all(
    Array.from({ length: firstPage.pagination.totalPages - 1 }, (_, index) =>
      candidatesApi.list({
        ...baseParams,
        page: index + 2,
      })
    )
  );

  return {
    ...firstPage,
    items: [firstPage.items, ...remainingPages.map((page) => page.items)].flat(),
  };
}

function PipelineCardBody({
  candidate,
  dragHandle,
}: {
  candidate: Candidate;
  dragHandle?: ReactNode;
}) {
  return (
    <CardContent className="space-y-4 p-4">
      <div className="flex items-start gap-3">
        <Avatar className="mt-0.5 h-10 w-10">
          <AvatarFallback className="text-xs gradient-primary text-primary-foreground">
            {getCandidateInitials(candidate.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{candidate.name}</p>
              <p className="truncate text-xs text-muted-foreground">{candidate.job?.title || "Unassigned job"}</p>
            </div>
            {dragHandle}
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {typeof candidate.aiScore === "number" ? (
              <Badge
                variant="outline"
                className={`rounded-full border px-2.5 py-1 text-xs ${scoreToneClass(candidate.aiScore)}`}
              >
                <Brain className="mr-1 h-3 w-3" />
                {candidate.aiScore}
              </Badge>
            ) : null}
            {candidate.job?.department ? (
              <Badge variant="outline" className="rounded-full px-2.5 py-1 text-xs">
                {candidate.job.department}
              </Badge>
            ) : null}
          </div>

          <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
            <p>{candidate.updatedAt ? `Updated ${formatRelative(candidate.updatedAt)}` : "Recently updated"}</p>
          </div>
        </div>
      </div>
    </CardContent>
  );
}

function PipelineCard({ candidate, canManageCandidates }: PipelineCardProps) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: candidate.id,
    disabled: !canManageCandidates,
  });

  const dragHandle = canManageCandidates ? (
    <button
      type="button"
      className="mt-0.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      aria-label={`Drag ${candidate.name}`}
      {...listeners}
      {...attributes}
    >
      <GripVertical className="h-4 w-4" />
    </button>
  ) : null;

  return (
    <Card
      ref={setNodeRef}
      style={{
        transform: isDragging ? undefined : CSS.Translate.toString(transform),
      }}
      className={cn(
        "border border-border/80 transition-shadow",
        canManageCandidates && !isDragging && "hover:-translate-y-0.5 hover:shadow-md",
        isDragging && "border-dashed border-border/50 bg-muted/20 shadow-none"
      )}
    >
      <div className={cn(isDragging && "invisible")}>
        <PipelineCardBody candidate={candidate} dragHandle={dragHandle} />
      </div>
    </Card>
  );
}

function DragPreview({ candidate }: { candidate: Candidate | null }) {
  if (!candidate) {
    return null;
  }

  return (
    <Card className="w-[min(300px,90vw)] cursor-grabbing border border-border/80 bg-card shadow-2xl ring-2 ring-primary/15">
      <PipelineCardBody candidate={candidate} />
    </Card>
  );
}

const resolveDropStage = (
  overId: string | undefined,
  candidates: Candidate[]
): CandidateStage | undefined => {
  if (!overId) {
    return undefined;
  }

  if (stageOrder.includes(overId as CandidateStage)) {
    return overId as CandidateStage;
  }

  const overCandidate = candidates.find((item) => item.id === overId);
  return overCandidate?.stage;
};

function PipelineColumn({ stage, candidates, canManageCandidates }: PipelineColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });

  return (
    <div className="min-w-[320px] flex-1">
      <div className="mb-3 flex items-center gap-3 px-1">
        <div className={`h-2.5 w-2.5 rounded-full border ${stageToneClass[stage]}`} />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">{stage}</h3>
          <p className="text-xs text-muted-foreground">{stageDescriptions[stage]}</p>
        </div>
        <Badge variant="secondary" className="ml-auto h-6 rounded-full px-2.5 text-xs">
          {candidates.length}
        </Badge>
      </div>

      <div
        ref={setNodeRef}
        className={cn(
          "min-h-[560px] space-y-3 rounded-[28px] border border-border/70 bg-muted/25 p-3 transition-colors",
          isOver && "bg-primary/5 ring-2 ring-primary/15"
        )}
      >
        {candidates.map((candidate) => (
          <PipelineCard key={candidate.id} candidate={candidate} canManageCandidates={canManageCandidates} />
        ))}
      </div>
    </div>
  );
}

export default function PipelinePage() {
  const { user } = useAuth();
  const { jobId } = useParams();
  const canManageCandidates = user?.role === "admin" || user?.role === "recruiter";
  const [filters, setFilters] = useState<CandidateFilters>({
    ...defaultCandidateFilters,
    job: jobId || "all",
  });
  const [jobOptions, setJobOptions] = useState<CandidateJobSummary[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  useEffect(() => {
    const nextJobFilter = jobId || "all";

    setFilters((current) =>
      current.job === nextJobFilter
        ? current
        : {
            ...current,
            job: nextJobFilter,
          }
    );
  }, [jobId]);

  useEffect(() => {
    let ignore = false;

    const loadPipeline = async () => {
      setLoading(true);
      setError(null);

      try {
        const candidatesResponse = await fetchAllCandidates(filters);
        if (!ignore) {
          setCandidates(candidatesResponse.items);
          setJobOptions(candidatesResponse.filters.jobs || []);
        }
      } catch (loadError) {
        if (!ignore) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load pipeline candidates");
        }
      } finally {
        if (!ignore) {
          setLoading(false);
        }
      }
    };

    void loadPipeline();

    return () => {
      ignore = true;
    };
  }, [filters]);

  const groupedCandidates = useMemo(() => groupCandidatesByStage(candidates), [candidates]);
  const activeDragCandidate = useMemo(
    () => candidates.find((candidate) => candidate.id === activeDragId) || null,
    [activeDragId, candidates]
  );
  const moveCandidateStage = async (candidateId: string, nextStage: CandidateStage) => {
    if (!canManageCandidates) {
      return;
    }

    const snapshot = candidates;
    setCandidates((current) =>
      current.map((candidate) =>
        candidate.id === candidateId
          ? {
              ...candidate,
              stage: nextStage,
              updatedAt: new Date().toISOString(),
            }
          : candidate
      )
    );

    try {
      const updatedCandidate = await candidatesApi.moveStage(candidateId, {
        stage: nextStage,
        reason: "Moved from pipeline board",
      });
      setCandidates((current) =>
        current.map((candidate) => (candidate.id === updatedCandidate.id ? updatedCandidate : candidate))
      );
      toast.success(`Candidate moved to ${nextStage}`);
    } catch (moveError) {
      setCandidates(snapshot);
      toast.error(moveError instanceof Error ? moveError.message : "Unable to update candidate stage");
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDragId(null);

    const candidateId = String(event.active.id);
    const nextStage = resolveDropStage(event.over ? String(event.over.id) : undefined, candidates);
    const currentCandidate = candidates.find((candidate) => candidate.id === candidateId);

    if (!currentCandidate || !nextStage || currentCandidate.stage === nextStage) {
      return;
    }

    await moveCandidateStage(candidateId, nextStage);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Pipeline</h1>
          <p className="mt-1 text-muted-foreground">
            Drag candidates between columns to update their pipeline stage.
          </p>
        </div>
        <div className="w-full max-w-xs">
          <Select value={filters.job} onValueChange={(value) => setFilters({ job: value })}>
            <SelectTrigger className="h-11 rounded-2xl">
              <SelectValue placeholder="All jobs" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All jobs</SelectItem>
              {jobOptions.map((job) => (
                <SelectItem key={job.id} value={job.id}>
                  {job.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <Alert variant="destructive" className="rounded-[28px]">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Unable to load the pipeline</AlertTitle>
          <AlertDescription className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button variant="outline" className="rounded-2xl" onClick={() => setFilters((current) => ({ ...current }))}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      ) : candidates.length === 0 ? (
        <EmptyState />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={(event) => setActiveDragId(String(event.active.id))}
          onDragEnd={(event) => void handleDragEnd(event)}
          onDragCancel={() => setActiveDragId(null)}
        >
          <div className="flex gap-4 overflow-x-auto pb-4">
            {stageOrder.map((stage) => (
              <PipelineColumn
                key={stage}
                stage={stage}
                candidates={groupedCandidates[stage]}
                canManageCandidates={canManageCandidates}
              />
            ))}
          </div>
          <DragOverlay dropAnimation={null}>
            <DragPreview candidate={activeDragCandidate} />
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
