"use client";

import { cn } from "@/lib/utils";

/**
 * A set of radio choices with a line of explanation each: native radios in a
 * fieldset, so arrow keys, the legend and the checked state come for free.
 */
export function ChoiceGroup<T extends string>({
  name,
  legend,
  value,
  options,
  onChange,
  className,
}: {
  name: string;
  legend: string;
  value: T;
  options: readonly { value: T; label: string; hint?: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <fieldset className={cn("space-y-2", className)} data-field={name}>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((option) => {
          const id = `${name}-${option.value.toLowerCase()}`;
          const checked = option.value === value;
          return (
            <label
              key={option.value}
              htmlFor={id}
              className={cn(
                "flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm",
                checked && "border-primary bg-muted/50",
              )}
            >
              <input
                id={id}
                type="radio"
                name={name}
                value={option.value}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="mt-0.5 size-4 accent-primary"
                aria-describedby={option.hint ? `${id}-hint` : undefined}
              />
              <span>
                <span className="font-medium">{option.label}</span>
                {option.hint && (
                  <span id={`${id}-hint`} className="block text-xs text-muted-foreground">
                    {option.hint}
                  </span>
                )}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
