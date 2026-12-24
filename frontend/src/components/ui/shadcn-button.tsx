import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../../lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:pointer-events-none disabled:opacity-50 [&_svg]:shrink-0",
  { variants: { variant: {
    default: "bg-primary text-on-primary shadow-sm hover:bg-primary/90",
    outline: "border border-outline bg-surface-container hover:bg-surface-container-high",
    ghost: "hover:bg-surface-container-high",
    link: "text-primary underline-offset-4 hover:underline",
  }, size: { default: "h-10 px-4 py-2", sm: "h-9 px-3", icon: "h-10 w-10" } },
  defaultVariants: { variant: "default", size: "default" } },
);

type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants> & { asChild?: boolean };
export const ShadcnButton = React.forwardRef<HTMLButtonElement, Props>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Component = asChild ? Slot : "button";
    return <Component className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props} />;
  },
);
ShadcnButton.displayName = "Button";
