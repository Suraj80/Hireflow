import {
  CalendarDays,
  Ellipsis,
  Eye,
  FilePenLine,
  MessageSquarePlus,
  Trash2,
  UserRoundCheck,
  UserRoundMinus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Candidate } from "@/features/candidates/types";

type CandidateActionsMenuProps = {
  candidate: Candidate;
  onView: (candidate: Candidate) => void;
  onEdit: (candidate: Candidate) => void;
  onMoveStage: (candidate: Candidate) => void;
  onScheduleInterview: (candidate: Candidate) => void;
  onAddNote: (candidate: Candidate) => void;
  onReject: (candidate: Candidate) => void;
  onArchive: (candidate: Candidate) => void;
};

export function CandidateActionsMenu({
  candidate,
  onView,
  onEdit,
  onMoveStage,
  onScheduleInterview,
  onAddNote,
  onReject,
  onArchive,
}: CandidateActionsMenuProps) {
  const showMoveStage = candidate.permissions.canMoveStage;
  const showSchedule = candidate.permissions.canScheduleInterview;
  const showAddNote = candidate.permissions.canAddNote;
  const showReject = candidate.permissions.canReject;
  const showArchive = candidate.permissions.canArchive;

  const secondaryWithoutMove = [showSchedule, showAddNote, showReject, showArchive];
  const secondaryWithoutMoveCount = secondaryWithoutMove.filter(Boolean).length;
  const showOverflowMenu = showMoveStage || secondaryWithoutMoveCount > 1;
  const showSingleSchedule = !showMoveStage && secondaryWithoutMoveCount === 1 && showSchedule;
  const showSingleNote = !showMoveStage && secondaryWithoutMoveCount === 1 && showAddNote;
  const showSingleReject = !showMoveStage && secondaryWithoutMoveCount === 1 && showReject;
  const showSingleArchive = !showMoveStage && secondaryWithoutMoveCount === 1 && showArchive;

  return (
    <div className="flex items-center justify-center gap-1">
      <Button
        variant="outline"
        size="icon"
        className="h-8 w-8 rounded-xl"
        onClick={() => onView(candidate)}
        aria-label={`View ${candidate.name}`}
      >
        <Eye className="h-3.5 w-3.5" />
      </Button>
      {candidate.permissions.canEdit ? (
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-xl"
          onClick={() => onEdit(candidate)}
          aria-label={`Edit ${candidate.name}`}
        >
          <FilePenLine className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {showSingleSchedule ? (
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-xl"
          onClick={() => onScheduleInterview(candidate)}
          aria-label={`Schedule interview for ${candidate.name}`}
        >
          <CalendarDays className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {showSingleNote ? (
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-xl"
          onClick={() => onAddNote(candidate)}
          aria-label={`Add note for ${candidate.name}`}
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {showSingleReject ? (
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-xl text-amber-700 hover:text-amber-700"
          onClick={() => onReject(candidate)}
          aria-label={`Reject ${candidate.name}`}
        >
          <UserRoundMinus className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {showSingleArchive ? (
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-xl text-destructive hover:text-destructive"
          onClick={() => onArchive(candidate)}
          aria-label={`Archive ${candidate.name}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      ) : null}
      {showOverflowMenu ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              className="h-8 w-8 rounded-xl"
              aria-label={`More actions for ${candidate.name}`}
            >
              <Ellipsis className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-2xl">
            {showMoveStage ? (
              <DropdownMenuItem className="rounded-xl" onClick={() => onMoveStage(candidate)}>
                <UserRoundCheck className="mr-2 h-4 w-4" />
                Move stage
              </DropdownMenuItem>
            ) : null}
            {showSchedule ? (
              <DropdownMenuItem className="rounded-xl" onClick={() => onScheduleInterview(candidate)}>
                <CalendarDays className="mr-2 h-4 w-4" />
                Schedule interview
              </DropdownMenuItem>
            ) : null}
            {showAddNote ? (
              <DropdownMenuItem className="rounded-xl" onClick={() => onAddNote(candidate)}>
                <MessageSquarePlus className="mr-2 h-4 w-4" />
                Add note
              </DropdownMenuItem>
            ) : null}
            {showReject ? (
              <DropdownMenuItem
                className="rounded-xl text-amber-700 focus:text-amber-700"
                onClick={() => onReject(candidate)}
              >
                <UserRoundMinus className="mr-2 h-4 w-4" />
                Reject candidate
              </DropdownMenuItem>
            ) : null}
            {showArchive ? (
              <>
                {showReject ? <DropdownMenuSeparator /> : null}
                <DropdownMenuItem
                  className="rounded-xl text-destructive focus:text-destructive"
                  onClick={() => onArchive(candidate)}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Archive candidate
                </DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}