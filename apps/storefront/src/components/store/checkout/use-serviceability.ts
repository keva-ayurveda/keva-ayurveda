"use client";

import { useEffect, useRef, useState } from "react";
import { ecommerce } from "@store/analytics";
import type { Serviceability } from "@store/storefront-kit";
import { storeApi } from "@/lib/store";
import { PIN_RE } from "./india";

export type PinCheck =
  | { state: "idle" }
  | { state: "checking"; pincode: string }
  | { state: "done"; pincode: string; result: Serviceability }
  | { state: "error"; pincode: string };

/**
 * Ask the API whether a PIN code is deliverable, and whether COD is offered there, as soon as six
 * digits are typed (short debounce for paste and autofill). The same answer can carry the city
 * and state for autofill. A failed lookup is not a "no": checkout still runs the real check.
 */
export function useServiceability(pincode: string, onResult?: (result: Serviceability) => void): PinCheck {
  const valid = PIN_RE.test(pincode);
  const [settled, setSettled] = useState<PinCheck>({ state: "idle" });
  // Latest callback without re-running the lookup when its identity changes.
  const callback = useRef(onResult);
  useEffect(() => {
    callback.current = onResult;
  });

  useEffect(() => {
    if (!valid) return;
    let alive = true;
    const timer = setTimeout(() => {
      storeApi.checkout
        .serviceability(pincode)
        .then((result) => {
          if (!alive) return;
          setSettled({ state: "done", pincode, result });
          callback.current?.(result);
          ecommerce.pincodeChecked({ serviceable: result.serviceable, codAvailable: result.cod });
        })
        .catch(() => {
          if (!alive) return;
          setSettled({ state: "error", pincode });
          ecommerce.pincodeChecked({ serviceable: null, codAvailable: null, error: true });
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [pincode, valid]);

  if (!valid) return { state: "idle" };
  // Anything settled for a different PIN is stale: the new one is being checked.
  if (settled.state === "idle" || settled.pincode !== pincode) return { state: "checking", pincode };
  return settled;
}
