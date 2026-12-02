"use client";

import { ComponentPropsWithoutRef, MouseEvent } from "react";
import { usePathname } from "next/navigation";

import { trackEvent } from "@/lib/analytics";
import { describeLink } from "@/lib/outbound";

type TrackedExternalLinkProps = ComponentPropsWithoutRef<"a"> & {
  eventName: string;
  eventParams?: Record<string, string | number | boolean | undefined>;
};

export function TrackedExternalLink({
  eventName,
  eventParams,
  onClick,
  ...props
}: TrackedExternalLinkProps) {
  const pathname = usePathname();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    const description =
      typeof props.href === "string" ? describeLink(props.href, pathname) : {};
    // Explicit params from the call site win over the derived ones.
    trackEvent(eventName, { ...description, ...eventParams });
    onClick?.(event);
  }

  return <a {...props} onClick={handleClick} />;
}
