import { LoaderCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

type ListResultsLoadingProps = {
  message?: string;
};

export function ListResultsLoading({ message = "Loading results…" }: ListResultsLoadingProps) {
  return (
    <Card className="rounded-[28px] border border-border/80 shadow-sm">
      <CardContent className="flex min-h-[320px] items-center justify-center gap-3 p-10 text-muted-foreground">
        <LoaderCircle className="h-5 w-5 shrink-0 animate-spin" />
        <span className="text-sm">{message}</span>
      </CardContent>
    </Card>
  );
}