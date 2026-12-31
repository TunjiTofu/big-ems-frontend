"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** False on the server and until React has taken over the page. A choice made before that would be lost. */
export const useIsReady = () => useSyncExternalStore(subscribe, () => true, () => false);
