/** A service that left the program, told once to who had its key. */
import { useEffect, useState } from "react";
import { api } from "../api.ts";

export function LeftNotice() {
  const [left, setLeft] = useState(false);
  useEffect(() => { let live = true; void api<{ left: boolean }>("ais/keyed").then(v => { if (live) setLeft(v.left); }, () => {}); return () => { live = false; }; }, []);
  return left ? <div className="notice warn aik-left" role="status"><p><b>O OpenRouter saiu do Primorion.</b> Ele passou a pedir crédito para criar a chave. A sua chave dele foi apagada deste computador. As conversas antigas continuam aqui: para continuar uma, escolha quem responde.</p><button type="button" className="secondary" onClick={() => { setLeft(false); void api("ais/left", {}).catch(() => {}); }}>Entendi</button></div> : null;
}
