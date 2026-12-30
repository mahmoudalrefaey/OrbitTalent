import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/api/client";
import { Avatar } from "@/components/avatar";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { cn, errorText } from "@/lib/utils";
import type { ProfileStore } from "./use-profile";

/** The photo as an address an <img> can show. Unlike a blob: address, it never has to be cleaned up. */
async function asAddress(file: Blob) {
  return new Promise<string>((done, failed) => {
    const reader = new FileReader();
    reader.onload = () => done(reader.result as string);
    reader.onerror = () => failed(reader.error);
    reader.readAsDataURL(file);
  });
}

interface PhotoProps {
  /** Changes with each new photo; empty when there is none. */
  photo: string;
  name: string;
  size: number;
  className?: string;
}

/** The signed-in person's photo, or their initials. */
export const Photo = (props: PhotoProps) => <PhotoView {...props} load={api.profilePhoto} />;

export function PhotoView({ photo, name, size, className, load }: PhotoProps & { load: () => Promise<Blob> }) {
  const { data: url, isPending } = useQuery({
    queryKey: ["photo", photo],
    queryFn: async () => asAddress(await load()),
    enabled: !!photo,
    staleTime: Infinity,
  });

  const style = { width: size, height: size };
  if (photo && isPending) return <span aria-hidden style={style} className={cn("block shrink-0 rounded-full bg-secondary", className)} />;
  if (photo && url)
    return <img src={url} alt="" style={style} className={cn("shrink-0 rounded-full object-cover", className)} />;
  return <Avatar name={name} size={size} className={className} />;
}

const MAX = 5 * 1024 * 1024;

/** Saves as soon as a photo is chosen. */
export function PhotoField({ store, name }: { store: ProfileStore; name: string }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const photo = store.profile?.photo ?? "";

  async function change(file: File | null) {
    setError(null);
    if (file && file.size > MAX) return setError("This photo is over 5 MB. Choose a smaller one.");
    setBusy(true);
    try {
      await store.show(await (file ? api.saveProfilePhoto(file) : api.removeProfilePhoto()));
      toast({ tone: "success", message: file ? "Your photo is saved." : "Your photo is removed." });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <Photo photo={photo} name={name} size={88} />
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" loading={busy} onClick={() => input.current?.click()}>
            {photo ? "Change photo" : "Add a photo"}
          </Button>
          {photo && (
            <Button type="button" variant="quiet-danger" disabled={busy} onClick={() => void change(null)}>
              Remove photo
            </Button>
          )}
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">JPG or PNG, up to 5 MB. Saved as soon as you choose it.</p>
        )}
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          aria-label="Photo file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be chosen again
            if (file) void change(file);
          }}
        />
      </div>
    </div>
  );
}
