import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, type CV } from "@/api/client";
import { useToast } from "@/components/toast";
import { errorText } from "@/lib/utils";
import { cvName } from "./shared";

/** Choosing a CV file and sending it. Put `input` on the page; `pick` opens the file window. */
export function useCvUpload({ label, onDone }: { label?: string; onDone?: (cv: CV) => void } = {}) {
  const qc = useQueryClient();
  const toast = useToast();
  const box = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const upload = useMutation({
    mutationFn: (file: File) => api.uploadCV(file, label?.trim() || undefined),
    onMutate: () => setError(""),
    onSuccess: async (cv) => {
      toast({ tone: "success", message: `Got ${cvName(cv)}. We're reading it now.` });
      await Promise.all([qc.invalidateQueries({ queryKey: ["cvs"] }), qc.invalidateQueries({ queryKey: ["guide"] })]);
      onDone?.(cv);
    },
    onError: (e) => setError(errorText(e)),
    onSettled: () => {
      if (box.current) box.current.value = "";
    },
  });
  const input = (
    <input
      ref={box}
      type="file"
      accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      className="sr-only"
      tabIndex={-1}
      aria-label="CV file"
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) upload.mutate(file);
      }}
    />
  );
  return { input, pick: () => box.current?.click(), busy: upload.isPending, error };
}
