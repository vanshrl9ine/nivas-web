"use client";

import { MyEnquiriesList } from "@/components/enquiries/my-enquiries";
import { RequireAuth } from "@/components/require-auth";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { leadApi } from "@/lib/api/endpoints";
import { enquiryRows } from "@/lib/my-enquiries";
import { useAsync } from "@/lib/use-async";

export default function MyEnquiriesPage() {
  return (
    <RequireAuth>
      <MyEnquiriesView />
    </RequireAuth>
  );
}

function MyEnquiriesView() {
  const { data, error, loading, reload } = useAsync(() => leadApi.myEnquiries(), []);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold">My enquiries</h1>
        <p className="text-sm text-muted-foreground">
          Homes you asked about and numbers you viewed, newest first.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load your enquiries</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{error.userMessage}</p>
            <Button size="sm" variant="outline" onClick={reload}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : loading && !data ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <MyEnquiriesList rows={enquiryRows(data ?? [])} />
      )}
    </div>
  );
}
