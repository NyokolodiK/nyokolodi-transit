"use client";

import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, MapPin } from "lucide-react";
import Input from "@/components/ui/Input";
import {
  fetchPlaceSuggestions,
  type PlaceSuggestion,
} from "@/lib/api/places";
import { cn } from "@/lib/utils";

export interface PlaceSelection {
  placeId: string;
  description: string;
}

interface AddressInputProps {
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onPlaceSelect?: (selection: PlaceSelection) => void;
  name?: string;
  placeholder?: string;
  invalid?: boolean;
}

const DEBOUNCE_MS = 300;
const MIN_CHARS = 3;

function newSessionToken(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2);
}

export default function AddressInput({
  value,
  onChange,
  onBlur,
  onPlaceSelect,
  name,
  placeholder,
  invalid,
}: AddressInputProps) {
  const [term, setTerm] = useState("");
  const [debouncedTerm, setDebouncedTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [dismissedTerm, setDismissedTerm] = useState("");
  const [sessionToken] = useState(newSessionToken);
  const listboxId = useId();

  useEffect(() => {
    const query = term.trim();
    if (query.length < MIN_CHARS) {
      setDebouncedTerm("");
      return;
    }
    const timer = setTimeout(() => setDebouncedTerm(query), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [term]);

  const suggestionsQuery = useQuery({
    queryKey: ["places", "autocomplete", sessionToken, debouncedTerm],
    queryFn: ({ signal }) =>
      fetchPlaceSuggestions(debouncedTerm, sessionToken, signal),
    enabled: debouncedTerm.length >= MIN_CHARS,
  });

  const suggestions: PlaceSuggestion[] =
    debouncedTerm && debouncedTerm !== dismissedTerm
      ? suggestionsQuery.data ?? []
      : [];
  const loading = suggestionsQuery.isFetching && debouncedTerm.length > 0;

  const handleInputChange = (next: string) => {
    onChange(next);
    setTerm(next);
    setDismissedTerm("");
    setActiveIndex(-1);
    if (next.trim().length < MIN_CHARS) {
      setOpen(false);
      return;
    }
    setOpen(true);
  };

  const selectSuggestion = (suggestion: PlaceSuggestion) => {
    const description = suggestion.description || suggestion.primary;
    onChange(description);
    onPlaceSelect?.({ placeId: suggestion.placeId, description });
    setDismissedTerm(debouncedTerm);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (index) => (index - 1 + suggestions.length) % suggestions.length
      );
    } else if (event.key === "Enter") {
      if (activeIndex >= 0) {
        event.preventDefault();
        selectSuggestion(suggestions[activeIndex]);
      }
    } else if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="relative">
      <Input
        type="text"
        name={name}
        value={value}
        placeholder={placeholder}
        icon={<MapPin className="w-4 h-4" />}
        autoComplete="off"
        spellCheck={false}
        className={invalid ? "border-red-300" : undefined}
        role="combobox"
        aria-expanded={open && suggestions.length > 0}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
        }
        onChange={(event) => handleInputChange(event.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (suggestions.length > 0) setOpen(true);
        }}
        onBlur={() => {
          setOpen(false);
          setActiveIndex(-1);
          onBlur?.();
        }}
      />

      {loading && (
        <span className="pointer-events-none absolute right-3 top-3 text-gray-400">
          <Loader2 className="w-4 h-4 animate-spin" />
        </span>
      )}

      {open && suggestions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-30 mt-1 w-full max-h-60 overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg"
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.placeId}
              id={`${listboxId}-option-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => {
                event.preventDefault();
                selectSuggestion(suggestion);
              }}
              onMouseEnter={() => setActiveIndex(index)}
              className={cn(
                "cursor-pointer px-3 py-2",
                index === activeIndex ? "bg-emerald-50" : "bg-white"
              )}
            >
              <span className="block text-xs sm:text-sm text-gray-900">
                {suggestion.primary}
              </span>
              {suggestion.secondary && (
                <span className="block text-[11px] text-gray-500">
                  {suggestion.secondary}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
