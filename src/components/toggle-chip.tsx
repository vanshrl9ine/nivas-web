import { badgeVariants } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * A pill that toggles, such as an amenity. A real button with `aria-pressed`,
 * so it is reachable with Tab, toggles with Space or Enter, and its state is
 * announced. A clickable Badge (a span) was none of those.
 */
export function ToggleChip({
  pressed,
  onPressedChange,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<"button">, "onClick" | "type"> & {
  pressed: boolean;
  onPressedChange: (pressed: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={() => onPressedChange(!pressed)}
      className={cn(
        badgeVariants({ variant: pressed ? "default" : "outline" }),
        "cursor-pointer font-normal outline-none hover:bg-muted aria-pressed:hover:bg-primary/80",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}
