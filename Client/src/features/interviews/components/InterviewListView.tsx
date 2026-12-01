import { ArrowUpDown, CheckCircle2, Ellipsis, Eye, MessageSquareMore, PencilLine, RotateCcw, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatInterviewDate, formatInterviewTime } from "@/features/interviews/helpers";
import { Interview, InterviewPagination } from "@/features/interviews/types";

type InterviewListViewProps = {
  items: Interview[];
  selectedIds: string[];
  pagination: InterviewPagination;
  onToggleSelected: (id: string) => void;
  onToggleAll: (ids: string[]) => void;
  onOpen: (id: string) => void;
  onEdit: (interview: Interview) => void;
  onReschedule: (interview: Interview) => void;
  onCancel: (interview: Interview) => void;
  onDelete: (interview: Interview) => void;
  onAddFeedback: (id: string) => void;
  onMarkCompleted: (interview: Interview) => void;
  onSortChange: (value: "scheduledAt-asc" | "scheduledAt-desc" | "candidate" | "status" | "round") => void;
  onPageChange: (page: number) => void;
};

export function InterviewListView({
  items,
  selectedIds,
  pagination,
  onToggleSelected,
  onToggleAll,
  onOpen,
  onEdit,
  onReschedule,
  onCancel,
  onDelete,
  onAddFeedback,
  onMarkCompleted,
  onSortChange,
  onPageChange,
}: InterviewListViewProps) {
  return (
    <Card className="rounded-[28px] border border-border/80 shadow-sm">
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              {["Candidate", "Job", "Round", "Date", "Time", "Duration", "Interviewers", "Actions"].map((header) => (
                <TableHead
                  key={header}
                  className={header === "Actions" ? "w-[1%] whitespace-nowrap text-center" : undefined}
                >
                  {header === "Actions" ? (
                    <span className="block text-center">Actions</span>
                  ) : (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1"
                      onClick={() => {
                        if (header === "Candidate") onSortChange("candidate");
                        if (header === "Round") onSortChange("round");
                        if (header === "Date") onSortChange("scheduledAt-asc");
                      }}
                    >
                      {header}
                      {["Candidate", "Round", "Date"].includes(header) && <ArrowUpDown className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => {
              const showMarkCompleted = item.permissions.canComplete;
              const showAddFeedback = item.permissions.canSubmitFeedback;
              const showCancel = item.permissions.canCancel;
              const showDelete = item.permissions.canDelete;
              const overflowActionCount = [showMarkCompleted, showAddFeedback, showCancel, showDelete].filter(Boolean).length;
              const showOverflowMenu = overflowActionCount > 1;
              const showSingleDelete = overflowActionCount === 1 && showDelete;
              const showSingleComplete = overflowActionCount === 1 && showMarkCompleted;
              const showSingleFeedback = overflowActionCount === 1 && showAddFeedback;
              const showSingleCancel = overflowActionCount === 1 && showCancel;

              return (
              <TableRow key={item.id} onClick={() => onOpen(item.id)} className="cursor-pointer">
                <TableCell>
                  <div>
                    <p className="font-medium">{item.candidate?.name}</p>
                    <p className="text-xs text-muted-foreground">{item.candidate?.email}</p>
                  </div>
                </TableCell>
                <TableCell>{item.job?.title}</TableCell>
                <TableCell>{item.round}</TableCell>
                <TableCell>{formatInterviewDate(item.scheduledAt)}</TableCell>
                <TableCell>{formatInterviewTime(item.scheduledAt)}</TableCell>
                <TableCell>{item.duration} min</TableCell>
                <TableCell className="max-w-[220px] truncate">{item.interviewers.map((entry) => entry.name).join(", ")}</TableCell>
                <TableCell className="w-[1%] whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      variant="outline"
                      size="icon"
                      className="h-8 w-8 rounded-xl"
                      onClick={() => onOpen(item.id)}
                      aria-label={`View interview for ${item.candidate?.name || "candidate"}`}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    {item.permissions.canEdit ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl"
                        onClick={() => onEdit(item)}
                        aria-label={`Edit interview for ${item.candidate?.name || "candidate"}`}
                      >
                        <PencilLine className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {item.permissions.canReschedule ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl"
                        onClick={() => onReschedule(item)}
                        aria-label={`Reschedule interview for ${item.candidate?.name || "candidate"}`}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {showSingleDelete ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl text-destructive hover:text-destructive"
                        onClick={() => onDelete(item)}
                        aria-label={`Delete interview for ${item.candidate?.name || "candidate"}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {showSingleComplete ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl"
                        onClick={() => onMarkCompleted(item)}
                        aria-label={`Mark interview completed for ${item.candidate?.name || "candidate"}`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {showSingleFeedback ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl"
                        onClick={() => onAddFeedback(item.id)}
                        aria-label={`Add feedback for ${item.candidate?.name || "candidate"}`}
                      >
                        <MessageSquareMore className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {showSingleCancel ? (
                      <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl"
                        onClick={() => onCancel(item)}
                        aria-label={`Cancel interview for ${item.candidate?.name || "candidate"}`}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                    {showOverflowMenu ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 rounded-xl"
                            aria-label={`More actions for ${item.candidate?.name || "candidate"}`}
                          >
                            <Ellipsis className="h-3.5 w-3.5" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52 rounded-2xl">
                          {showMarkCompleted ? (
                            <DropdownMenuItem className="rounded-xl" onClick={() => onMarkCompleted(item)}>
                              <CheckCircle2 className="mr-2 h-4 w-4" />
                              Mark completed
                            </DropdownMenuItem>
                          ) : null}
                          {showAddFeedback ? (
                            <DropdownMenuItem className="rounded-xl" onClick={() => onAddFeedback(item.id)}>
                              <MessageSquareMore className="mr-2 h-4 w-4" />
                              Add feedback
                            </DropdownMenuItem>
                          ) : null}
                          {showCancel ? (
                            <DropdownMenuItem className="rounded-xl" onClick={() => onCancel(item)}>
                              <XCircle className="mr-2 h-4 w-4" />
                              Cancel
                            </DropdownMenuItem>
                          ) : null}
                          {showDelete ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                className="rounded-xl text-destructive focus:text-destructive"
                                onClick={() => onDelete(item)}
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                Delete
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </div>
                </TableCell>
              </TableRow>
            );
            })}
          </TableBody>
        </Table>

        <div className="flex flex-col gap-3 border-t border-border/80 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-muted-foreground">
            Page {pagination.page} of {pagination.totalPages} | {pagination.total} interviews
          </p>
          <div className="flex gap-2">
            <Button variant="outline" className="rounded-2xl" disabled={pagination.page <= 1} onClick={() => onPageChange(pagination.page - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              className="rounded-2xl"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => onPageChange(pagination.page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
