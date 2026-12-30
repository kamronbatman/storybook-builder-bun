import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
const buttonVariants = cva("inline-flex items-center rounded-md px-4 py-2 text-sm font-medium", { variants: { variant: { default: "bg-primary text-primary-foreground", outline: "border border-primary" } }, defaultVariants: { variant: "default" } });
export function Button({ className, variant, asChild = false, ...props }: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "button";
  const [n, setN] = React.useState(0);
  return <Comp data-slot="button" data-n={n} onClick={() => setN(n + 1)} className={cn(buttonVariants({ variant, className }))} {...props} />;
}
export { buttonVariants };
