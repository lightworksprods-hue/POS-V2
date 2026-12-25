import React, { useEffect, useState } from 'react';

function canAnimate(pageKey) {
  try {
    return !window.sessionStorage.getItem(`jat-pos-number-animation:${pageKey}`);
  } catch {
    return true;
  }
}

function randomValue(target, integer) {
  if (!target) return Math.floor(Math.random() * 10);
  const value = Math.random() * Math.max(1, Math.abs(target) * .9);
  return integer ? Math.round(value) : value;
}

export default function AnimatedNumber({
  value,
  pageKey,
  format = (number) => number.toLocaleString(),
  integer = false,
  as: Element = 'span',
  className = '',
}) {
  const target = Number(value) || 0;
  const shouldAnimate = canAnimate(pageKey);
  const [displayValue, setDisplayValue] = useState(() => (
    shouldAnimate ? randomValue(target, integer) : target
  ));

  useEffect(() => {
    if (!shouldAnimate) {
      setDisplayValue(target);
      return undefined;
    }

    let elapsed = 0;
    const timer = window.setInterval(() => {
      elapsed += 70;
      if (elapsed >= 840) {
        setDisplayValue(target);
        window.clearInterval(timer);
        try {
          window.sessionStorage.setItem(`jat-pos-number-animation:${pageKey}`, '1');
        } catch {
          // Session storage is optional; the number can still animate.
        }
        return;
      }
      setDisplayValue(randomValue(target, integer));
    }, 70);

    return () => window.clearInterval(timer);
  }, [integer, pageKey, shouldAnimate, target]);

  return <Element className={`animated-number ${className}`.trim()}>{format(displayValue)}</Element>;
}
