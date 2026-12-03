import { useCallback, useRef, useState } from 'react';
import type React from 'react';

interface UseBottomSheetSwipeOptions {
  /** Called when the user drags past threshold or flings downward */
  onClose: () => void;
  /** Minimum downward distance in px to close (default 84) */
  distanceThreshold?: number;
  /** Minimum downward velocity in px/ms to fling-close (default 0.55) */
  velocityThreshold?: number;
  /** Maximum visual drag offset in px (default 280) */
  maxOffset?: number;
}

export interface BottomSheetSwipeResult {
  offsetY: number;
  isDragging: boolean;
  /** Inline style to apply to the sliding sheet container */
  sheetStyle: React.CSSProperties | undefined;
  /** Touch handlers to attach to the drag handle and/or sheet header */
  handleProps: {
    onTouchStart: (e: React.TouchEvent) => void;
    onTouchMove: (e: React.TouchEvent) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
}

/**
 * Reusable swipe-down-to-close hook for mobile bottom sheets.
 * Tracks vertical finger movement 1:1 with both distance and fling-velocity detection.
 */
export function useBottomSheetSwipe({
  onClose,
  distanceThreshold = 84,
  velocityThreshold = 0.55,
  maxOffset = 280,
}: UseBottomSheetSwipeOptions): BottomSheetSwipeResult {
  const [offsetY, setOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const lastOffsetRef = useRef(0);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    startYRef.current = e.touches[0].clientY;
    startTimeRef.current = performance.now();
    lastOffsetRef.current = 0;
    setIsDragging(true);
  }, []);

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!startYRef.current || e.touches.length !== 1) return;
      const delta = e.touches[0].clientY - startYRef.current;
      if (delta > 0) {
        const clamped = Math.min(delta, maxOffset);
        lastOffsetRef.current = clamped;
        setOffsetY(clamped);
      } else {
        lastOffsetRef.current = 0;
        setOffsetY(0);
      }
    },
    [maxOffset]
  );

  const finishDrag = useCallback(() => {
    const distance = lastOffsetRef.current;
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocity = distance / elapsed; // px per ms

    startYRef.current = 0;
    lastOffsetRef.current = 0;
    setIsDragging(false);

    if (distance >= distanceThreshold || (distance > 32 && velocity >= velocityThreshold)) {
      setOffsetY(0);
      onClose();
    } else {
      setOffsetY(0);
    }
  }, [distanceThreshold, velocityThreshold, onClose]);

  const sheetStyle: React.CSSProperties | undefined =
    offsetY > 0
      ? {
          transform: `translateY(${offsetY}px)`,
          transition: 'none',
          willChange: 'transform',
        }
      : undefined;

  return {
    offsetY,
    isDragging,
    sheetStyle,
    handleProps: {
      onTouchStart,
      onTouchMove,
      onTouchEnd: finishDrag,
      onTouchCancel: finishDrag,
    },
  };
}
