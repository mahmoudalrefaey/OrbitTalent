import { useState } from "react";
import { api } from "@/api/client";
import { InlineAlert } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/utils";

export function MyData() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function download() {
    setBusy(true);
    setError(null);
    try {
      await api.downloadMyData();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      {error && (
        <InlineAlert tone="error" title="Your data wasn't downloaded">
          {error}
        </InlineAlert>
      )}
      <Button variant="secondary" loading={busy} onClick={download}>
        Download my data
      </Button>
    </div>
  );
}
