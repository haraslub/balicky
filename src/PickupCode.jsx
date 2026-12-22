import React, { useLayoutEffect, useRef } from "react";

export default function PickupCode({ children }) {
  const ref = useRef(null);

  useLayoutEffect(() => {
    const line = ref.current;
    const text = line.firstElementChild;
    function fit() {
      // Always start at the design size so a shorter code can grow again.
      line.style.fontSize = "";
      const available = line.getBoundingClientRect().width;
      const width = text.getBoundingClientRect().width;
      if (available > 0 && width > available) {
        const size = parseFloat(getComputedStyle(line).fontSize);
        line.style.fontSize =
          Math.floor((size * (available - 2)) / width) + "px";
      }
    }

    fit();
    // The card can resize and the font can finish loading after the first
    // render. Measure both, then change the size outside the observer callback.
    let frame;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    observer.observe(line);
    observer.observe(text);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [children]);

  return (
    <strong className="code-line" ref={ref}>
      <span>{children}</span>
    </strong>
  );
}
