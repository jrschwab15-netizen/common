import { useLayoutEffect, useRef } from "react";

export function useScreenTransition<Element extends HTMLElement>(screen: string, enabled = true) {
  const ref = useRef<Element>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!enabled || !element?.animate) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (motion.matches) return;

    const animation = element.animate(
      [{ opacity: 0.72 }, { opacity: 1 }],
      { duration: 160, easing: "ease-out" },
    );
    const cancelForReducedMotion = () => {
      if (motion.matches) animation.cancel();
    };
    motion.addEventListener("change", cancelForReducedMotion);
    return () => {
      motion.removeEventListener("change", cancelForReducedMotion);
      animation.cancel();
    };
  }, [screen, enabled]);

  return ref;
}
