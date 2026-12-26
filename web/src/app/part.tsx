import { startTransition, useLayoutEffect, useState, type ComponentType, type ReactNode } from "react";

/**
 * A part of a page that lives in a file of its own.
 *
 * React.lazy holds back what it reveals for 0.3 s after showing a placeholder, even when the file is already here.
 * This draws the part as soon as its file has arrived, in pieces small enough that taps are answered in between.
 * A file that cannot be loaded surfaces in the page's error boundary, as it does with React.lazy.
 */
export function part<P extends object>(load: () => Promise<ComponentType<P>>) {
  let pending: Promise<ComponentType<P>> | undefined;
  /** Ask for the file; asking again reuses the first request unless it failed. */
  const preload = () => {
    pending ??= load().catch((error: unknown) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
  function Part({ fallback = null, ...props }: P & { fallback?: ReactNode }) {
    const [state, setState] = useState<{ Component?: ComponentType<P>; error?: unknown }>({});
    useLayoutEffect(() => {
      let alive = true;
      preload().then(
        (Component) => alive && startTransition(() => setState({ Component })),
        (error: unknown) => alive && setState({ error }),
      );
      return () => { alive = false; };
    }, []);
    if (state.error) throw state.error;
    const { Component } = state;
    return Component ? <Component {...(props as unknown as P)} /> : fallback;
  }
  return { Part, preload };
}
