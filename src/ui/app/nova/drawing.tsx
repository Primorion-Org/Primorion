/** The drawing that a person brought, made with elements of the interface. Nothing of the file is put on the page: only the shapes that drawing.ts understood. */
import { createElement, type ReactElement } from "react";
import type { Drawing, Shape } from "../../../catalog/drawing.ts";

const one = (s: Shape, key: number): ReactElement => createElement(s.tag, { ...s.set, key }, ...(s.kids ?? []).map(one));
export const Shapes = ({ of, className }: { of: Drawing; className?: string }) => <svg className={className} viewBox={of.box.join(" ")} aria-hidden="true">{of.shapes.map(one)}</svg>;
