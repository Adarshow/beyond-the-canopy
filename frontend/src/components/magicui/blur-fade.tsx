// Adapted from the Magic UI Blur Fade registry component.
// https://magicui.design/docs/components/blur-fade
"use client"

import { useRef } from "react"
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  type MotionProps,
  type UseInViewOptions,
  type Variants,
} from "motion/react"

type MarginType = UseInViewOptions["margin"]

interface BlurFadeProps extends MotionProps {
  /** The content to be animated. */
  children: React.ReactNode
  /** The class name to be applied to the component. */
  className?: string
  /** Custom animation variants for motion component. */
  variant?: {
    hidden: { y: number }
    visible: { y: number }
  }
  /** Duration (seconds) for the animation. */
  duration?: number
  /** Delay (seconds) before the animation starts. */
  delay?: number
  /** Offset for the animation. */
  offset?: number
  /** Direction for the animation (`up`, `down`, `left`, `right`). */
  direction?: "up" | "down" | "left" | "right"
  /** Whether to trigger animation when component is in view. */
  inView?: boolean
  /** Margin for triggering the in-view animation. */
  inViewMargin?: MarginType
  /** Amount of blur to apply during the animation. */
  blur?: string
}

const getFilter = (v: Variants[string]) =>
  typeof v === "function" ? undefined : v.filter

export function BlurFade({
  children,
  className,
  variant,
  duration = 0.4,
  delay = 0,
  offset = 6,
  direction = "down",
  inView = false,
  inViewMargin = "-50px",
  blur = "6px",
  ...props
}: BlurFadeProps) {
  const reduceMotion = useReducedMotion()
  const ref = useRef(null)
  const inViewResult = useInView(ref, { once: true, margin: inViewMargin })
  const isInView = !inView || inViewResult
  const defaultVariants: Variants = {
    hidden: {
      [direction === "left" || direction === "right" ? "x" : "y"]:
        direction === "right" || direction === "down" ? -offset : offset,
      opacity: 0,
      filter: `blur(${blur})`,
    },
    visible: {
      x: 0,
      y: 0,
      opacity: 1,
      filter: `blur(0px)`,
      transitionEnd: { filter: "none", transform: "none" },
    },
  }
  const combinedVariants = variant ?? defaultVariants

  const hiddenFilter = getFilter(combinedVariants.hidden)
  const visibleFilter = getFilter(combinedVariants.visible)

  const shouldTransitionFilter =
    hiddenFilter != null &&
    visibleFilter != null &&
    hiddenFilter !== visibleFilter

  return (
    <AnimatePresence>
      <motion.div
        ref={ref}
        initial={reduceMotion ? false : "hidden"}
        animate={reduceMotion || isInView ? "visible" : "hidden"}
        exit="hidden"
        variants={combinedVariants}
        transition={{
          delay: reduceMotion ? 0 : 0.04 + delay,
          duration: reduceMotion ? 0 : duration,
          ease: "easeOut",
          ...(shouldTransitionFilter ? { filter: { duration } } : {}),
        }}
        className={className}
        {...props}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  )
}

