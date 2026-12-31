/** The doors of the screens that load only when they open. Each door brings the styles, and says so if the piece is not there anymore. */
import { Component, lazy, Suspense, type ReactNode } from "react";
import { Skeleton } from "./motion.tsx";
import "./panel.css";
import "./projects.css";

/** The Primorion was updated with this page open: the piece of before is gone. */
class Door extends Component<{ children: ReactNode }, { lost: boolean }> {
  override state = { lost: false };
  static getDerivedStateFromError() { return { lost: true }; }
  override render() { return this.state.lost ? <div className="card" role="alert"><p>Esta tela não abriu. Os seus dados estão guardados.</p><div className="row"><button type="button" className="secondary" onClick={() => location.reload()}>Abrir de novo</button></div></div> : this.props.children; }
}
const PanelScreen = lazy(() => import("./panel.tsx").then(m => ({ default: m.Panel }))), ProjectsScreen = lazy(() => import("./projects.tsx").then(m => ({ default: m.Projects }))), New = lazy(() => import("./project-new.tsx").then(m => ({ default: m.NewProject })));
export const Panel = () => <Door><Suspense fallback={<Skeleton kind="items" label="Abrindo o Painel" />}><PanelScreen /></Suspense></Door>;
export const Projects = ({ id }: { id?: string | undefined }) => <Door><Suspense fallback={<Skeleton kind="items" label="Abrindo os projetos" />}><ProjectsScreen {...(id ? { id } : {})} /></Suspense></Door>;
/** “Novo projeto”, from another screen. */
export const NewProjectDoor = (props: Parameters<typeof import("./project-new.tsx").NewProject>[0]) => <Door><Suspense fallback={null}><New {...props} /></Suspense></Door>;
