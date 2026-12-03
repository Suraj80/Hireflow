import { KeyboardEvent, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Plus, X } from "lucide-react";

type TagSelectorProps = {
  values: string[];
  onChange: (values: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  limit?: number;
  disabled?: boolean;
  inputClassName?: string;
  rounded?: boolean;
  showSuggestions?: boolean;
  layout?: "inline" | "stacked";
};

export function TagSelector({
  values,
  onChange,
  suggestions = [],
  placeholder = "Type and press Enter",
  limit = 10,
  disabled = false,
  inputClassName,
  rounded = true,
  showSuggestions = true,
  layout = "inline",
}: TagSelectorProps) {
  const [inputValue, setInputValue] = useState("");

  const addValue = (rawValue: string) => {
    const nextValue = rawValue.trim().toLowerCase();

    if (!nextValue || values.includes(nextValue) || values.length >= limit) {
      setInputValue("");
      return;
    }

    onChange([...values, nextValue]);
    setInputValue("");
  };

  const removeValue = (value: string) => {
    onChange(values.filter((item) => item !== value));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addValue(inputValue);
    }

    if (event.key === "Backspace" && !inputValue && values.length) {
      removeValue(values[values.length - 1]);
    }
  };

  const remainingSuggestions = suggestions.filter((suggestion) => !values.includes(suggestion.toLowerCase()));
  const atLimit = values.length >= limit;

  const valueBadges = values.map((value) => (
    <Badge
      key={value}
      variant="secondary"
      className={cn("gap-1 px-3 py-1", rounded ? "rounded-full" : "rounded-md")}
    >
      <span>{value}</span>
      {!disabled && (
        <button
          type="button"
          onClick={() => removeValue(value)}
          className={cn("text-muted-foreground transition hover:text-foreground", rounded ? "rounded-full" : "rounded-md")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </Badge>
  ));

  const inputPlaceholder = atLimit ? `Limit reached (${limit})` : placeholder;

  if (layout === "stacked") {
    return (
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:flex-wrap">
          <Input
            value={inputValue}
            onChange={(event) => setInputValue(event.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              if (inputValue.trim()) {
                addValue(inputValue);
              }
            }}
            placeholder={inputPlaceholder}
            disabled={disabled || atLimit}
            className={cn("h-11 rounded-2xl", inputClassName ?? "w-full max-w-[220px] sm:w-[220px]")}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled || atLimit || !inputValue.trim()}
            onClick={() => addValue(inputValue)}
            className="h-11 shrink-0 rounded-2xl px-5"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </div>
        {values.length > 0 ? <div className="flex flex-wrap gap-2">{valueBadges}</div> : null}
      </div>
    );
  }

  return (
    <div className={cn("border border-border bg-background/70 p-3", rounded ? "rounded-2xl" : "rounded-none")}>
      <div className="flex flex-wrap gap-2">
        {valueBadges}
        <Input
          value={inputValue}
          onChange={(event) => setInputValue(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (inputValue.trim()) {
              addValue(inputValue);
            }
          }}
          placeholder={inputPlaceholder}
          disabled={disabled || atLimit}
          className={cn(
            "h-9 min-w-[180px] flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0",
            inputClassName,
          )}
        />
        {!disabled && inputValue.trim() && !atLimit && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => addValue(inputValue)}
            className={cn(rounded ? "rounded-full" : "rounded-none")}
          >
            <Plus className="mr-1 h-3.5 w-3.5" />
            Add
          </Button>
        )}
      </div>
      {showSuggestions && remainingSuggestions.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {remainingSuggestions.slice(0, 8).map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              disabled={disabled}
              onClick={() => addValue(suggestion)}
              className={cn(
                "border border-border px-2.5 py-1 text-xs text-muted-foreground transition hover:border-primary/40 hover:text-foreground",
                rounded ? "rounded-full" : "rounded-none",
                disabled && "cursor-not-allowed opacity-60",
              )}
            >
              {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
