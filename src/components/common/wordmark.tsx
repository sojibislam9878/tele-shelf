import { cn } from "@/lib/utils";

/**
 * The name sitting on its shelf: a blue bar under the word, a touch wider
 * than the text. The one decorative element in the interface.
 */
export function Wordmark({ size = "md", className }: { size?: "md" | "lg"; className?: string }) {
  return (
    <span className={cn("inline-flex w-fit flex-col items-start", className)}>
      <span
        className={cn(
          "font-semibold tracking-[-0.02em] text-foreground",
          size === "lg" ? "text-4xl leading-none" : "text-lg leading-none",
        )}
      >
        Tele-Shelf
      </span>
      <span
        aria-hidden
        className={cn(
          "-mr-[0.35em] self-stretch rounded-full bg-primary",
          size === "lg" ? "mt-2.5 h-[5px]" : "mt-1.5 h-[3px]",
        )}
      />
    </span>
  );
}
