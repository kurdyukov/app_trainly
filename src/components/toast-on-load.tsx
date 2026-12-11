"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";

/** Shows a one-off confirmation passed in the address (?ok=...) after a redirect. */
export function ToastOnLoad({ message }: { message?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (message) {
      toast.success(message);
      // Drop ?ok= but keep anything else in the address.
      const params = new URLSearchParams(window.location.search);
      params.delete("ok");
      const rest = params.toString();
      router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
    }
  }, [message, pathname, router]);
  return null;
}
