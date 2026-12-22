"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { SearchCombobox } from "@/components/search/search-combobox";
import { Button } from "@/components/ui/button";
import type { SearchCriteria } from "@/lib/api/types";
import { rememberSearch } from "@/lib/recent-searches";
import { searchPathFor } from "@/lib/seo/urls";
import { cn } from "@/lib/utils";

/**
 * The search box of the home page and, with `city`, of a city page: it then
 * searches and suggests in that city. Works as a plain form until hydrated.
 */
export function HomeSearchForm({
  city,
  placeholder,
  className,
}: {
  city?: string;
  placeholder?: string;
  className?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const criteria: SearchCriteria = city ? { city } : {};

  function search(next: SearchCriteria) {
    rememberSearch(next);
    router.push(searchPathFor(next));
  }

  return (
    <form
      role="search"
      action="/search"
      className={cn("relative flex max-w-xl gap-2", className)}
      onSubmit={(event) => {
        event.preventDefault();
        search({ ...criteria, q: query.trim() || undefined });
      }}
    >
      {city && <input type="hidden" name="city" value={city} />}
      <SearchCombobox
        value={query}
        onValueChange={setQuery}
        criteria={criteria}
        onSearch={search}
        city={city}
        cityOnly
        placeholder={placeholder}
      />
      <Button type="submit" size="lg" className="h-11">
        <Search className="size-4" aria-hidden />
        Search
      </Button>
    </form>
  );
}
