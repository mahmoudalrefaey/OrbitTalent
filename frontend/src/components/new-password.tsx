import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label, Progress } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

export const PASSWORD_MIN = 8;

const STRENGTH = ["Weak", "Weak", "Fair", "Good", "Strong"] as const;

/** 0 to 4. */
function strengthOf(password: string): number {
  return [
    password.length >= PASSWORD_MIN,
    /[a-z]/.test(password) && /[A-Z]/.test(password),
    /\d/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;
}

/** The field where someone who is joining chooses their password. */
export function NewPassword({
  value,
  onChange,
  problem,
}: {
  value: string;
  onChange: (password: string) => void;
  problem?: string | null;
}) {
  const [show, setShow] = useState(false);
  const strength = strengthOf(value);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="password">Choose a password</Label>
      <div className="relative">
        <Input
          id="password"
          type={show ? "text" : "password"}
          autoComplete="new-password"
          className="pr-9"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={!!problem}
          aria-describedby="password-help"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
        >
          {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
      {value && (
        <div className="space-y-1 pt-1">
          <Progress value={(strength / 4) * 100} label="Password strength" />
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Password strength</span>
            <span className={cn("font-medium", strength <= 1 ? "text-danger" : strength === 2 ? "text-warning" : "text-success")}>
              {STRENGTH[strength]}
            </span>
          </div>
        </div>
      )}
      <p id="password-help" role={problem ? "alert" : undefined} className={problem ? "text-xs text-danger" : "text-xs text-muted-foreground"}>
        {problem || `At least ${PASSWORD_MIN} characters`}
      </p>
    </div>
  );
}
