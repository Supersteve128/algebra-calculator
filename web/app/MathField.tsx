"use client";

import React, { useEffect, useId, useRef } from "react";
import "mathlive"; // registers <math-field>


type MathLiveRange = unknown;

type MathLiveSelection = {
    ranges?: MathLiveRange[];
    direction?: string;
};

type MathLiveElement = HTMLElement & {
    getValue?: (...args: unknown[]) => string;
    setValue?: (...args: unknown[]) => void;
    selection?: MathLiveSelection;
    selectionIsCollapsed?: boolean;
    focus?: () => void;
};

export type MathFieldProps = {
    latex: string;
    onLatexChange?: (latex: string) => void;
    readOnly?: boolean;
    placeholder?: string;

    onSelectionChange?: (selectedLatex: string, anchorRect: DOMRect) => void;
    onFocusChange?: (isFocused: boolean) => void;

    style?: React.CSSProperties;
};

export default function MathField({
    latex,
    onLatexChange,
    readOnly,
    placeholder,
    onSelectionChange,
    onFocusChange,
    style,
}: MathFieldProps) {
    // React-safe stable id (no Math.random)
    const reactId = useId();
    const id = `mf-${reactId.replace(/[:]/g, "")}`;

    const innerRef = useRef<MathLiveElement | null>(null);
    const lastSelRef = useRef("");

    // Attach the element AFTER mount (no ref prop during render)
    useEffect(() => {
        innerRef.current = document.getElementById(id) as MathLiveElement | null;
    }, [id]);

    // React -> MathLive (prop updates)
    useEffect(() => {
        const el = innerRef.current;
        if (!el) return;
        try {
            const current = (el.getValue?.("latex") as string) ?? "";
            if (current !== latex) el.setValue?.(latex ?? "");
        } catch { }
    }, [latex]);

    // MathLive -> React (typing)
    useEffect(() => {
        const el = innerRef.current;
        if (!el) return;

        const onInput = () => {
            if (!onLatexChange) return;
            try {
                onLatexChange(((el.getValue?.("latex") as string) ?? "") || "");
            } catch { }
        };

        el.addEventListener("input", onInput);
        return () => el.removeEventListener("input", onInput);
    }, [onLatexChange]);

    // Selection + focus
    useEffect(() => {
        const el = innerRef.current;
        if (!el) return;

        const reportSelection = () => {
            let sel = "";
            try {
                if (!el.selectionIsCollapsed) {
                    const r = el.selection?.ranges?.[0];
                    if (r) sel = (el.getValue?.(r, "latex") as string) ?? "";
                }
            } catch { }

            lastSelRef.current = sel;
            onSelectionChange?.(sel, (el as HTMLElement).getBoundingClientRect());
        };

        const onFocus = () => onFocusChange?.(true);
        const onBlur = () => onFocusChange?.(false);

        el.addEventListener("selection-change", reportSelection);
        el.addEventListener("pointerup", reportSelection);
        el.addEventListener("keyup", reportSelection);
        el.addEventListener("focus", onFocus);
        el.addEventListener("blur", onBlur);

        return () => {
            el.removeEventListener("selection-change", reportSelection);
            el.removeEventListener("pointerup", reportSelection);
            el.removeEventListener("keyup", reportSelection);
            el.removeEventListener("focus", onFocus);
            el.removeEventListener("blur", onBlur);
        };
    }, [onSelectionChange, onFocusChange]);
    return (
        <div style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
            {/* Drag handle */}
            <div
                draggable={!readOnly}
                onDragStart={(e) => {
                    const sel = lastSelRef.current || latex || "";
                    if (!sel.trim()) {
                        e.preventDefault();
                        return;
                    }
                    e.dataTransfer.setData("text/latex", sel);
                    e.dataTransfer.setData("text/plain", sel);
                    e.dataTransfer.effectAllowed = "copy";
                }}
                title={readOnly ? "" : "Drag selected LaTeX"}
                style={{
                    width: 26,
                    borderRadius: 10,
                    border: "1px solid #ddd",
                    background: "#f7f7f7",
                    cursor: readOnly ? "default" : "grab",
                    userSelect: "none",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    opacity: readOnly ? 0.4 : 0.9,
                }}
            >
                ⋮⋮
            </div>

            {/* The actual MathLive field (NOT draggable) */}
            <math-field
                id={id}
                readOnly={!!readOnly}   /* IMPORTANT: fix the flipped boolean */
                placeholder={placeholder ?? ""}
                tabIndex={readOnly ? -1 : 0}
                role="textbox"
                onMouseDown={() => {
                    try {
                        innerRef.current?.focus?.();
                    } catch { }
                }}
                style={{
                    flex: 1,
                    display: "block",
                    width: "100%",
                    minHeight: 54,
                    padding: "12px",
                    border: "1px solid #ddd",
                    borderRadius: 12,
                    fontSize: 22,
                    background: readOnly ? "#fafafa" : "white",
                    cursor: readOnly ? "default" : "text",
                    ...(style ?? {}),
                }}
            />
        </div>
    );
}