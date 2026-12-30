import { forwardRef, type SelectHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { fieldClass } from "@/components/ui/input";

/** Styled native <select>: the right choice for short option lists. */
export const Select = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    // Browsers count every <select> as read-only, which would make it look switched off.
    className={cn(fieldClass, "h-11 w-auto cursor-pointer pr-8 read-only:bg-card disabled:bg-secondary", className)}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";
