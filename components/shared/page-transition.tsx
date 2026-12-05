'use client';

/**
 * Batch 4 (S333, speed, owner 5/12): a light CSS fade-in for each new screen. The old framer-motion version waited
 * for the previous screen's exit animation before showing the next one (every screen switch was slower) and pulled
 * framer-motion into every page. Follows the device's «reduce motion» (motion-safe).
 */
import { usePathname } from 'next/navigation';
import { ReactNode } from 'react';

export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div key={pathname} className="h-full w-full motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      {children}
    </div>
  );
}
