"use client";

import { createContext, useContext, type ReactNode } from "react";

const ManagedHeadingContext = createContext<Record<string, string>>({});

export function ManagedHeadingProvider({
  values,
  children,
}: {
  values: Record<string, string>;
  children: ReactNode;
}) {
  return <ManagedHeadingContext.Provider value={values}>{children}</ManagedHeadingContext.Provider>;
}

export function SeoHeadingText({ id, children }: { id: string; children: ReactNode }) {
  const values = useContext(ManagedHeadingContext);
  const override = values[id]?.trim();
  if (!override) return <>{children}</>;
  const lines = override.split("\n");

  return (
    <>
      {lines.map((line, index) => (
        <span key={`${id}-${index}`}>
          {line}
          {index < lines.length - 1 && (
            <br className={id === "services-heading" ? "hidden sm:block" : undefined} />
          )}
        </span>
      ))}
    </>
  );
}
