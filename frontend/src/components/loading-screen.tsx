import { motion, useReducedMotion } from "framer-motion";
import { Logo } from "@/components/logo";

/** First app load only. The orbit turns once, then holds still (DESIGN_SYSTEM §11.4). */
export function LoadingScreen({ label = "Getting things ready…" }: { label?: string }) {
  const reduce = useReducedMotion();
  return (
    <div role="status" className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background">
      <motion.div
        initial={reduce ? false : { rotate: -90, opacity: 0 }}
        animate={{ rotate: 0, opacity: 1 }}
        transition={{ duration: 0.6, ease: [0.3, 0, 0, 1] }}
      >
        <Logo variant="symbol" height={48} />
      </motion.div>
      <p className="text-body text-muted-foreground">{label}</p>
    </div>
  );
}
