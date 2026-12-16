"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchPathFor } from "@/lib/seo/urls";

/** The hero's free-text search: the only interactive part of the hero. */
export function HomeSearchForm({ city, placeholder }: { city?: string; placeholder?: string }) {
  const router = useRouter();
  const [query, setQuery] = useState("");

  return (
    <form
      role="search"
      className="mx-auto mt-8 flex max-w-xl gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const q = query.trim();
        router.push(searchPathFor({ ...(q ? { q } : {}), ...(city ? { city } : {}) }));
      }}
    >
      <Input
        className="h-11"
        aria-label="Search listings"
        placeholder={placeholder ?? "Try: 2 bhk koramangala with parking"}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Button type="submit" size="lg">
        <Search className="size-4" aria-hidden />
        Search
      </Button>
    </form>
  );
}
