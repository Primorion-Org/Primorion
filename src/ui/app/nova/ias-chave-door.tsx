/** The group “Para conversar”, brought only when the screen of the AIs opens. */
import { lazy, Suspense } from "react";
import { Skeleton } from "./motion.tsx";
import "./ias-chave.css";

const Piece = lazy(() => import("./ias-chave.tsx").then(m => ({ default: m.TalkAis })));
export const TalkAis = () => <Suspense fallback={<section className="card"><Skeleton rows={4} label="Vendo as IAs para conversar" /></section>}><Piece /></Suspense>;
