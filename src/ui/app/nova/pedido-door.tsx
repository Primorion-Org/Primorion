/** The open request, brought only when one opens. */
import { Component, lazy, Suspense, type ComponentProps, type ReactNode } from "react";
import { Skeleton } from "./motion.tsx";
import "./pedido.css";

const Piece = lazy(() => import("./pedido-aberto.tsx").then(m => ({ default: m.Order })));
/** The Primorion was updated with this page open: the piece of before is not there anymore. */
class Safe extends Component<{ children: ReactNode }, { lost: boolean }> {
  override state = { lost: false };
  static getDerivedStateFromError() { return { lost: true }; }
  override render() { return this.state.lost ? <div className="card" role="alert"><p>A tela do pedido não abriu. O pedido está guardado, e o que estava andando continua.</p><div className="row"><button type="button" className="secondary" onClick={() => location.reload()}>Abrir de novo</button></div></div> : this.props.children; }
}
export const Order = (props: ComponentProps<typeof Piece>) => <Safe><Suspense fallback={<Skeleton rows={4} label="Abrindo o pedido" />}><Piece {...props} /></Suspense></Safe>;
