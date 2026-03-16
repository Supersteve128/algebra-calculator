"use client";

import React from "react";
import katex from "katex";

export default function MathTex({ tex, title }: { tex: string; title?: string }) {
  const html = katex.renderToString(tex, {
    throwOnError: false,
    displayMode: false,
    strict: "ignore",
  });

  return (
    <span
      title={title}
      dangerouslySetInnerHTML={{ __html: html }}
      style={{ display: "inline-block" }}
    />
  );
}
