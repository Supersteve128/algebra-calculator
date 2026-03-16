// web/app/ast/Inspector.tsx
"use client";

import React, { useMemo } from "react";
import type { Expr } from "./nodes";
import { getNodeAtPath, listChildren, short } from "./path";

type Props = {
    expr: Expr;
    selectedPath: string | null;
    onSelect: (path: string | null) => void;
};

export default function Inspector({ expr, selectedPath, onSelect }: Props) {
    const info = useMemo(() => {
        if (!selectedPath) return null;
        return getNodeAtPath(expr, selectedPath);
    }, [expr, selectedPath]);

    const children = useMemo(() => {
        if (!info) return [];
        return listChildren(info.node);
    }, [info]);

    return (
        <aside
            style={{
                border: "1px solid #e8e8e8",
                borderRadius: 16,
                padding: 12,
                background: "white",
            }}
        >
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Inspector</div>

            {!selectedPath || !info ? (
                <div style={{ opacity: 0.7, fontSize: 13 }}>
                    Click something in the expression to inspect it.
                </div>
            ) : (
                <>
                    <div style={{ fontSize: 12, opacity: 0.7 }}>Selected</div>
                    <div style={{ marginTop: 4, fontSize: 14 }}>
                        <b>{info.node.type}</b> <span style={{ opacity: 0.7 }}>({short(info.node)})</span>
                    </div>

                    <div style={{ marginTop: 10, fontSize: 12, opacity: 0.7 }}>Path</div>
                    <div
                        style={{
                            marginTop: 4,
                            fontFamily: "ui-monospace, Menlo, Monaco, monospace",
                            fontSize: 12,
                            padding: 8,
                            borderRadius: 10,
                            background: "#fafafa",
                            border: "1px solid #eee",
                            overflowX: "auto",
                        }}
                    >
                        {selectedPath}
                    </div>

                    <div style={{ marginTop: 12, display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <button
                            onClick={() => onSelect(null)}
                            style={{
                                padding: "8px 10px",
                                borderRadius: 10,
                                border: "1px solid #ddd",
                                background: "white",
                                cursor: "pointer",
                            }}
                        >
                            Clear selection
                        </button>
                    </div>

                    <div style={{ marginTop: 14, fontSize: 12, opacity: 0.7 }}>Children</div>

                    {children.length === 0 ? (
                        <div style={{ marginTop: 6, opacity: 0.7, fontSize: 13 }}>
                            (No children — this is a leaf node.)
                        </div>
                    ) : (
                        <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
                            {children.map((c) => {
                                const childPath = `${selectedPath}.${c.pathSuffix}`;
                                return (
                                    <button
                                        key={childPath}
                                        onClick={() => onSelect(childPath)}
                                        style={{
                                            textAlign: "left",
                                            padding: "8px 10px",
                                            borderRadius: 12,
                                            border: "1px solid #eee",
                                            background: "#fafafa",
                                            cursor: "pointer",
                                            fontFamily: "ui-monospace, Menlo, Monaco, monospace",
                                            fontSize: 12,
                                        }}
                                        title={childPath}
                                    >
                                        {c.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </>
            )}
        </aside>
    );
}